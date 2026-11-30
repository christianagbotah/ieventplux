import { db } from '../../lib/db'
import { errors } from '../api'
import { orderReference } from '../ids'
import { activeFeeVersion, computePlatformFee } from '../fees'
import { getSetting } from '../settings'
import { checkoutLinePrice, normalizeCheckoutLines, checkedMinor, checkoutPromotionDiscount, promotionHasCapacity } from '../checkout-policy'
import { supportedTicketCheckoutCurrency } from '../paid-currency-policy'
import { ticketOrderShadowIntent } from '../ticket-payment-intent'
import { publishNotification } from './notify'
import {isQaFinancialRecord,QA_MONEY_BLOCKED} from '../qa-fixture-policy'

/**
 * Order creation with database-enforced inventory reservations.
 *
 * Concurrency: PostgreSQL conditional UPDATE atomically checks sellability,
 * price snapshot, sale window and sold+reserved+requested <= quota. An advisory
 * transaction lock serializes concurrent checkouts for the same user/event so
 * per-buyer limits cannot be bypassed by overlapping requests.
 */

export interface CreateOrderInput {
  eventId: string
  userId?: string | null
  buyerName: string
  buyerEmail: string
  buyerPhone?: string | null
  discountCode?: string | null
  items: { ticketTypeId: string; qty: number }[]
}

export interface CreateOrderResult {
  orderReference: string
  status: string
  totalMinor: number
  kind: 'PAID' | 'FREE'
  expiresAt: Date
}

export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const lines = normalizeCheckoutLines(input.items)

  const event = await db.event.findUnique({ where: { id: input.eventId }, include: { ticketTypes: { where: { active: true } } } })
  if (!event) throw errors.notFound('Event not found.')
  if (!['PUBLISHED', 'LIVE', 'POSTPONED'].includes(event.status)) throw errors.conflict('This event is not open for bookings.')
  if (event.deletedAt) throw errors.notFound('Event not found.')

  const now = new Date()
  const fee = await activeFeeVersion()
  const reservationMinutes = await getSetting('reservationMinutes')

  // Pre-validate items
  let subtotal = 0
  let gross = 0
  let groupDiscount = 0
  const validated: { ticketTypeId: string; qty: number; unitPriceMinor: number; lineTotalMinor: number; discountMinor: number; groupMinQty: number | null; groupPctOff: number | null }[] = []
  for (const item of lines) {
    const qty = item.qty
    const tt = event.ticketTypes.find((t) => t.id === item.ticketTypeId)
    if (!tt) throw errors.badRequest('Invalid ticket type.')
    if (!supportedTicketCheckoutCurrency(tt.priceMinor, tt.currency)) throw errors.unavailable('CURRENCY_NOT_SUPPORTED', 'Paid checkout in this ticket currency is not available yet. Please contact the organizer.')
    if (tt.saleStartsAt && tt.saleStartsAt > now) throw errors.conflict(`Sales for ${tt.name} have not opened yet.`)
    if (tt.saleEndsAt && tt.saleEndsAt < now) throw errors.conflict(`Sales for ${tt.name} have closed.`)
    // Re-check lifetime and reserved-order buyer caps inside the transaction,
    // under a per-event/user database lock, rather than in this stale pre-read.
    if (qty > tt.perBuyerLimit) throw errors.conflict(`Maximum ${tt.perBuyerLimit} tickets per buyer for ${tt.name}.`)
    const unit = tt.priceMinor
    const { grossMinor, lineTotalMinor, discountMinor } = checkoutLinePrice(unit, qty, tt.groupMinQty, tt.groupPctOff)
    gross = checkedMinor(gross + grossMinor)
    subtotal = checkedMinor(subtotal + lineTotalMinor)
    groupDiscount = checkedMinor(groupDiscount + discountMinor)
    validated.push({ ticketTypeId: tt.id, qty, unitPriceMinor: unit, lineTotalMinor, discountMinor, groupMinQty: tt.groupMinQty, groupPctOff: tt.groupPctOff })
  }

  // Discount code (single code per order)
  let orderDiscount = 0
  let appliedCode: string | null = null
  if (input.discountCode) {
    const dc = await db.discountCode.findUnique({ where: { eventId_code: { eventId: event.id, code: input.discountCode.toUpperCase() } } })
    if (dc && dc.active && (!dc.expiresAt || dc.expiresAt > now) && dc.usedCount < dc.maxUses && subtotal > 0) {
      orderDiscount = checkoutPromotionDiscount(subtotal, dc.pctOff, dc.amountOffMinor)
      appliedCode = dc.code
    } else {
      throw errors.badRequest('This discount code is not valid.')
    }
  }

  const total = checkedMinor(subtotal - orderDiscount)
  const totalDiscount = checkedMinor(groupDiscount + orderDiscount)
  if(total>0&&isQaFinancialRecord({eventId:event.id,orgId:event.orgId,userId:input.userId,buyerEmail:input.buyerEmail}))throw errors.forbidden(QA_MONEY_BLOCKED)
  if (total > 0 && (!Number.isSafeInteger(fee.ticketCommissionBp) || fee.ticketCommissionBp < 0 || fee.ticketCommissionBp > 10_000 || fee.currency !== 'GHS')) throw errors.unavailable('INVALID_FEE_CONFIGURATION', 'Payment fee configuration is unavailable.')
  const platformFee = checkedMinor(total > 0 ? computePlatformFee(total, fee) : 0)
  const kind: 'PAID' | 'FREE' = total > 0 ? 'PAID' : 'FREE'
  const reference = orderReference()
  const expiresAt = new Date(now.getTime() + reservationMinutes * 60 * 1000)

  // Consistent ticket-type lock ordering avoids PostgreSQL deadlocks when
  // multiple buyers select the same tiers in a different visual order.
  validated.sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId))

  const { order, notice } = await db.$transaction(async (tx) => {
    // Lock identity to prevent two checkouts for the same buyer from both
    // reading the old per-buyer total and reserving past the configured cap.
    if (input.userId) {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${event.id}), hashtext(${input.userId}))`
    }
    const currentEvent = await tx.event.findUnique({ where: { id: event.id }, select: { status: true, deletedAt: true } })
    if (!currentEvent || currentEvent.deletedAt || !['PUBLISHED', 'LIVE', 'POSTPONED'].includes(currentEvent.status)) {
      throw errors.conflict('This event is no longer accepting bookings.')
    }
    const claimAt = new Date()
    for (const item of validated) {
      const tt = await tx.ticketType.findUnique({ where: { id: item.ticketTypeId } })
      if (!tt || tt.eventId !== event.id || !tt.active) throw errors.conflict('A ticket type is no longer available. Refresh your selection.')
      if (!supportedTicketCheckoutCurrency(tt.priceMinor, tt.currency)) throw errors.unavailable('CURRENCY_NOT_SUPPORTED', 'Paid checkout in this ticket currency is not available yet.')
      if (input.userId) {
        const prior = await tx.orderItem.aggregate({
          where: {
            ticketTypeId: item.ticketTypeId,
            order: { userId: input.userId, eventId: event.id, OR: [
              { status: 'PAID' },
              { status: 'PENDING_PAYMENT', expiresAt: { gt: claimAt } },
              { status: 'DRAFT', expiresAt: { gt: claimAt } },
              { status: 'EXCEPTION_REVIEW' },
            ] },
          },
          _sum: { qty: true },
        })
        if ((prior._sum.qty ?? 0) + item.qty > tt.perBuyerLimit) {
          throw errors.conflict(`Per-buyer limit reached for ${tt.name} (maximum ${tt.perBuyerLimit}, including active reservations).`)
        }
      }
      // One atomic SQL statement protects the final seat against competing
      // checkouts AND organizer quota edits. Row locking is handled by PG.
      // Price and group-policy comparisons ensure no stale quote is charged.
      const claimed = await tx.$executeRaw`
        UPDATE "TicketType"
        SET "reservedCount" = "reservedCount" + ${item.qty}
        WHERE "id" = ${item.ticketTypeId}
          AND "eventId" = ${event.id}
          AND "active" = TRUE
          AND ("priceMinor" = 0 OR "currency" = 'GHS')
          AND "priceMinor" = ${item.unitPriceMinor}
          AND "groupMinQty" IS NOT DISTINCT FROM ${item.groupMinQty}::integer
          AND "groupPctOff" IS NOT DISTINCT FROM ${item.groupPctOff}::integer
          AND "perBuyerLimit" >= ${item.qty}
          AND ("saleStartsAt" IS NULL OR "saleStartsAt" <= NOW())
          AND ("saleEndsAt" IS NULL OR "saleEndsAt" > NOW())
          AND ("quota" = 0 OR "soldCount" + "reservedCount" + ${item.qty} <= "quota")
      `
      if (claimed !== 1) throw errors.conflict(`Ticket availability or pricing changed for ${tt.name}. Refresh the page and try again.`)
    }
    // Lock promotion after ticket rows, matching the fulfilment write order.
    // The row lock serializes checkouts across different buyers AND tiers.
    if (appliedCode) {
      const codes = await tx.$queryRaw<Array<{ active: boolean; maxUses: number; usedCount: number; expiresAt: Date | null; pctOff: number | null; amountOffMinor: number | null }>>`
        SELECT "active", "maxUses", "usedCount", "expiresAt", "pctOff", "amountOffMinor"
        FROM "DiscountCode" WHERE "eventId" = ${event.id} AND "code" = ${appliedCode} FOR UPDATE
      `
      const code = codes[0]
      const promotionClaimAt = new Date()
      if (!code || !code.active || (code.expiresAt && code.expiresAt <= promotionClaimAt) ||
          checkoutPromotionDiscount(subtotal, code.pctOff, code.amountOffMinor) !== orderDiscount) {
        throw errors.conflict('The discount changed or expired. Refresh checkout.')
      }
      const where = { eventId: event.id, discountCode: appliedCode }
      // Count historical free redemptions too (older free fulfilment did not
      // increment usedCount). Paid/refunded orders do not release a redemption.
      const consumed = await tx.order.count({ where: { ...where, OR: [
        { paidAt: { not: null } }, { status: { in: ['PAID', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED'] } },
      ] } })
      const pending = await tx.order.count({ where: { ...where, paidAt: null, OR: [
        { status: { in: ['PENDING_PAYMENT', 'DRAFT'] }, expiresAt: { gt: promotionClaimAt } },
        { status: 'EXCEPTION_REVIEW' },
      ] } })
      if (!promotionHasCapacity(Math.max(consumed, code.usedCount), pending, code.maxUses)) {
        throw errors.conflict('This discount code has reached its redemption limit.')
      }
    }
    const created = await tx.order.create({
      data: {
        reference,
        orgId: event.orgId,
        eventId: event.id,
        userId: input.userId ?? null,
        buyerName: input.buyerName.slice(0, 120),
        buyerEmail: input.buyerEmail.slice(0, 160).toLowerCase(),
        buyerPhone: input.buyerPhone?.slice(0, 24) ?? null,
        kind,
        status: kind === 'FREE' ? 'DRAFT' : 'PENDING_PAYMENT',
        currency: 'GHS',
        subtotalMinor: subtotal,
        discountMinor: totalDiscount,
        platformFeeMinor: platformFee,
        totalMinor: total,
        feeVersionId: fee.feeVersionId,
        feeSnapshot: JSON.stringify(fee),
        discountCode: appliedCode,
        expiresAt,
      },
    })
    for (const item of validated) {
      await tx.orderItem.create({
        data: {
          orderId: created.id,
          ticketTypeId: item.ticketTypeId,
          qty: item.qty,
          unitPriceMinor: item.unitPriceMinor,
          discountMinor: item.discountMinor,
          lineTotalMinor: item.lineTotalMinor,
        },
      })
      await tx.inventoryReservation.create({
        data: { orderId: created.id, ticketTypeId: item.ticketTypeId, qty: item.qty, status: 'ACTIVE', expiresAt },
      })
    }
    // Persist the allocation in the same transaction as the order/reservations.
    // Existing Hubtel/simulator fulfilment remains the sole execution path.
    const shadow = ticketOrderShadowIntent(created)
    if (shadow) await tx.platformPaymentIntent.create({ data: shadow })
    const organizer = await tx.organization.findFirst({ where: { id: event.orgId, deletedAt: null, status: 'ACTIVE' }, select: { ownerId: true } })
    const recipient = organizer && organizer.ownerId !== input.userId
      ? await tx.user.findFirst({ where: { id: organizer.ownerId, status: 'ACTIVE', deletedAt: null }, select: { id: true } }) : null
    const notice = recipient ? await tx.notification.create({ data: {
      userId: recipient.id, type: 'ORDER_CREATED', title: 'New ticket reservation',
      body: `A new ${kind === 'FREE' ? 'free RSVP reservation' : 'ticket order awaiting payment'} was created for ${event.title.slice(0, 120)}.`,
      link: `#/organizer?tab=orders&orgId=${encodeURIComponent(event.orgId)}&eventId=${encodeURIComponent(event.id)}`,
    } }) : null
    return { order: created, notice }
  })
  if (notice) await publishNotification(notice)

  return { orderReference: order.reference, status: order.status, totalMinor: order.totalMinor, kind, expiresAt }
}

/** Release expired reservations and expire stale orders (worker sweep). */
export async function releaseExpiredReservations(): Promise<{ released: number; ordersExpired: number }> {
  const now = new Date()
  const expired = await db.inventoryReservation.findMany({ where: { status: 'ACTIVE', expiresAt: { lt: now } }, include: { order: true } })
  let released = 0
  const orderIds = new Set<string>()
  for (const res of expired) {
    await db.$transaction(async (tx) => {
      const fresh = await tx.inventoryReservation.findUnique({ where: { id: res.id } })
      if (!fresh || fresh.status !== 'ACTIVE' || fresh.expiresAt > new Date()) return
      const claimed = await tx.inventoryReservation.updateMany({ where: { id: res.id, status: 'ACTIVE', expiresAt: { lte: now } }, data: { status: 'EXPIRED', releasedAt: now } })
      if (claimed.count !== 1) return
      const stock = await tx.ticketType.updateMany({ where: { id: res.ticketTypeId, reservedCount: { gte: fresh.qty } }, data: { reservedCount: { decrement: fresh.qty } } })
      if (stock.count !== 1) throw errors.conflict('Reservation stock is inconsistent; reconciliation required.')
      orderIds.add(res.orderId)
      released += 1
    })
  }
  let ordersExpired = 0
  for (const orderId of orderIds) {
    const order = await db.order.findUnique({ where: { id: orderId }, include: { reservations: true, payments: true } })
    if (!order) continue
    if (['DRAFT', 'PENDING_PAYMENT'].includes(order.status) && order.expiresAt && order.expiresAt < now) {
      const hasSuccess = order.payments.some((p) => p.status === 'SUCCESS')
      if (!hasSuccess) {
        const result = await db.order.updateMany({ where: { id: order.id, status: { in: ['DRAFT', 'PENDING_PAYMENT'] }, expiresAt: { lt: now } }, data: { status: 'EXPIRED' } })
        ordersExpired += result.count
      }
    }
  }
  return { released, ordersExpired }
}
