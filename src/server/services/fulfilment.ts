import { db } from '../../lib/db'
import { confirmedAmountMatches } from '../hubtel/security-policy'
import { errors } from '../api'
import { ticketCode } from '../ids'
import {postTicketReceipt} from '../ticket-receipt-ledger'
import {promotionHasCapacity} from '../checkout-policy'
import { notifyUser, queueMessage } from './notify'
import {isQaFinancialRecord,QA_MONEY_BLOCKED} from '../qa-fixture-policy'

/**
 * Idempotent payment fulfilment.
 *
 * Guarantees (brief §8/§9, acceptance cases 3–7):
 *  - A ticket is issued only after authoritative payment confirmation or valid free RSVP.
 *  - Repeated callbacks / duplicate processing produce ONE business fulfilment
 *    (order status check + ledger idempotency key + unique ticket codes).
 *  - Late success against expired inventory: fulfil only if capacity can still be
 *    reserved, otherwise route to the explicit exception/refund workflow — never
 *    oversell and never tell a charged customer the payment vanished.
 *  - Multiple successful attempts on one order are detected and routed for resolution.
 */

export interface FulfilOutcome {
  outcome: 'FULFILLED' | 'ALREADY_PAID' | 'EXCEPTION_CAPACITY' | 'REJECTED'
  detail: string
}

/** Authoritative confirmation and all business effects are one transaction.
 * Any failure leaves the attempt retryable; no partial tickets or journal.
 * Ambiguous legacy state is never repaired by guessing a second allocation. */
export async function fulfilPaidOrder(params: { orderId: string; paymentAttemptId: string; amountMinor: number; providerPaymentId?: string | null; source: string }): Promise<FulfilOutcome> {
 const {orderId,paymentAttemptId,amountMinor}=params
 const result=await db.$transaction(async tx=>{
  const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "Order" WHERE "id"=${orderId} FOR UPDATE`
  if(!locked.length)throw errors.notFound('Order not found.')
  await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id"=${paymentAttemptId} FOR UPDATE`
  const order=await tx.order.findUniqueOrThrow({where:{id:orderId},include:{items:true,event:{include:{org:true}}}})
  const attempt=await tx.paymentAttempt.findUniqueOrThrow({where:{id:paymentAttemptId}})
  const finish=(outcome:FulfilOutcome['outcome'],detail:string,notice?:{title:string;body:string;type:string})=>({outcome,detail,notice,order})
  if(isQaFinancialRecord(order))return finish('REJECTED',QA_MONEY_BLOCKED)
  if(attempt.orderId!==order.id||order.kind!=='PAID'||order.currency!=='GHS'||attempt.currency!==order.currency||amountMinor!==attempt.amountMinor||amountMinor!==order.totalMinor||!Number.isSafeInteger(amountMinor)||amountMinor<=0) return finish('REJECTED','Invalid payment/order binding.')
  if(!['HUBTEL','SIMULATOR'].includes(attempt.provider)|| (attempt.provider==='SIMULATOR'&&process.env.NODE_ENV==='production') || (attempt.provider!=='SIMULATOR'&&params.source==='CALLBACK'))return finish('REJECTED','Unverified payment source.')
  if(attempt.status==='REVERSED')return finish('REJECTED','Reversed payment cannot issue tickets.')
  const saleKey='order-payment:'+order.id+':'+attempt.id,reviewKey='order-receipt-review:'+order.id+':'+attempt.id
  const journal=await tx.ledgerJournal.findUnique({where:{idempotencyKey:saleKey}})
  const reviewJournal=await tx.ledgerJournal.findUnique({where:{idempotencyKey:reviewKey}})
  if(journal||reviewJournal)return finish(journal?'ALREADY_PAID':'EXCEPTION_CAPACITY','Receipt already recorded; no repeated business effect.')
  const markSuccess=async(reason:string|null)=>tx.paymentAttempt.update({where:{id:attempt.id},data:{
   status:'SUCCESS',verifiedAt:attempt.verifiedAt??new Date(),lastStatusAt:new Date(),failureReason:reason,
   ...(params.providerPaymentId?{providerPaymentId:params.providerPaymentId}:{}),rawResult:JSON.stringify({source:params.source})
  }})
  const ticketCount=await tx.ticket.count({where:{orderId}})
  const priorSale=await tx.ledgerJournal.findFirst({where:{refType:'ORDER_PAYMENT',refId:order.id}})
  const otherSuccess=await tx.paymentAttempt.count({where:{orderId,status:'SUCCESS',id:{not:attempt.id}}})
  // Pre-existing SUCCESS + issued tickets without a journal is ambiguous. Do
  // not credit a second payment or reissue; flag for independent finance review.
  if(attempt.status==='SUCCESS'&&(ticketCount||order.paidAt||priorSale)){
   await markSuccess('REVIEW: legacy successful attempt without its receipt journal.')
   return finish('REJECTED','Historical receipt requires independent reconciliation.')
  }
  const review=async(reason:string)=>{
   await postTicketReceipt(tx,{orderId,attemptId:attempt.id,orgId:order.orgId,amountMinor,feeMinor:0,review:true,reference:order.reference})
   await markSuccess('REVIEW: '+reason)
   // Preserve original paid/refunded entitlement and accounting on excess receipts.
   if(!order.paidAt&&!ticketCount&&!priorSale&&!['PAID','REFUNDED','REFUND_PENDING','PARTIALLY_REFUNDED'].includes(order.status))
    await tx.order.update({where:{id:orderId},data:{status:'EXCEPTION_REVIEW',exceptionReason:reason}})
   return finish('EXCEPTION_CAPACITY','Verified receipt held for manual reconciliation; no automatic refund.',{type:'PAYMENT_REVIEW',title:'Payment under review',body:'Your payment for '+order.reference+' was received and requires finance review. No additional tickets or automatic refund have been issued.'})
  }
  if(ticketCount||order.paidAt||priorSale||otherSuccess||!['PENDING_PAYMENT','EXPIRED','DRAFT'].includes(order.status))return review('Additional or ambiguous payment receipt.')
  if(!Number.isSafeInteger(order.platformFeeMinor)||order.platformFeeMinor<0||order.platformFeeMinor>amountMinor)return review('Invalid historical fee allocation.')
  if(order.event.deletedAt||order.event.org.deletedAt||order.event.org.status!=='ACTIVE'||!['PUBLISHED','LIVE','POSTPONED'].includes(order.event.status))return review('Event no longer accepts bookings.')
  if(order.event.visibility==='INVITE_ONLY'&&(!order.userId||!await tx.rsvp.findFirst({where:{eventId:order.eventId,userId:order.userId,status:'APPROVED'},select:{id:true}})))return review('Invitation no longer approved.')
  const items=[...order.items].sort((a,b)=>a.ticketTypeId.localeCompare(b.ticketTypeId))
  if(!items.length||new Set(items.map(i=>i.ticketTypeId)).size!==items.length||items.some(i=>!Number.isSafeInteger(i.qty)||i.qty<1||i.qty>10))return review('Invalid historical order items.')
  // Lock reservation rows before stock rows, as the expiry sweep does.
  await tx.$queryRaw`SELECT "id" FROM "InventoryReservation" WHERE "orderId"=${orderId} ORDER BY "ticketTypeId","id" FOR UPDATE`
  const reservations=await tx.inventoryReservation.findMany({where:{orderId}})
  if(reservations.some(r=>r.status==='CONSUMED'||(r.status==='ACTIVE'&&!items.some(i=>i.ticketTypeId===r.ticketTypeId))))return review('Inconsistent reservation history.')
  const claims:{item:typeof items[number];held:string|null;name:string}[]=[]
  for(const item of items){
   await tx.$queryRaw`SELECT "id" FROM "TicketType" WHERE "id"=${item.ticketTypeId} FOR UPDATE`
   const tier=await tx.ticketType.findUnique({where:{id:item.ticketTypeId}})
   const active=reservations.filter(r=>r.ticketTypeId===item.ticketTypeId&&r.status==='ACTIVE')
   if(!tier||tier.eventId!==order.eventId||!tier.active||active.length>1||(active[0]&&active[0].qty!==item.qty))return review('Ticket allocation no longer available.')
   const held=active[0]
   // Active holds still occupy stock even if their timestamp passed. Released
   // holds need new capacity; all tiers are prechecked while locked.
   if(tier.reservedCount<0||tier.soldCount<0||(held&&tier.reservedCount<item.qty)|| (tier.quota>0&&tier.soldCount+tier.reservedCount+(held?0:item.qty)>tier.quota))return review('Late receipt: ticket capacity unavailable.')
   claims.push({item,held:held?.id??null,name:tier.name})
  }
  if(order.discountCode){
   const codes=await tx.$queryRaw<Array<{id:string;usedCount:number;maxUses:number}>>`SELECT "id","usedCount","maxUses" FROM "DiscountCode" WHERE "eventId"=${order.eventId} AND "code"=${order.discountCode} FOR UPDATE`
   const code=codes[0]
   const where={eventId:order.eventId,discountCode:order.discountCode,id:{not:orderId}}
   const consumed=await tx.order.count({where:{...where,OR:[{paidAt:{not:null}},{status:{in:['PAID','REFUND_PENDING','REFUNDED','PARTIALLY_REFUNDED']}}]}})
   const pending=await tx.order.count({where:{...where,paidAt:null,OR:[{status:{in:['PENDING_PAYMENT','DRAFT']},expiresAt:{gt:new Date()}},{status:'EXCEPTION_REVIEW'}]}})
   if(!code||!promotionHasCapacity(Math.max(code.usedCount,consumed),pending,code.maxUses))return review('Late receipt: promotion allocation unavailable.')
   await tx.discountCode.update({where:{id:code.id},data:{usedCount:{increment:1}}})
  }
  const now=new Date()
  for(const {item,held,name} of claims){
   if(held)await tx.inventoryReservation.update({where:{id:held},data:{status:'CONSUMED'}})
   else await tx.inventoryReservation.create({data:{orderId,ticketTypeId:item.ticketTypeId,qty:item.qty,status:'CONSUMED',expiresAt:now}})
   await tx.ticketType.update({where:{id:item.ticketTypeId},data:{soldCount:{increment:item.qty},...(held?{reservedCount:{decrement:item.qty}}:{})}})
   for(let i=0;i<item.qty;i++)await tx.ticket.create({data:{eventId:order.eventId,ticketTypeId:item.ticketTypeId,orderId,userId:order.userId,holderName:order.buyerName,holderEmail:order.buyerEmail,code:ticketCode(),qrSecret:ticketCode(),status:'VALID',seatInfo:name}})
  }
  await tx.invoice.create({data:{orgId:order.orgId,orderId,number:'RCPT-'+order.reference,description:'Tickets — '+order.event.title,amountMinor,currency:order.currency,status:'PAID',paidAt:now}})
  await postTicketReceipt(tx,{orderId,attemptId:attempt.id,orgId:order.orgId,amountMinor,feeMinor:order.platformFeeMinor,review:false,reference:order.reference})
  await tx.order.update({where:{id:orderId},data:{status:'PAID',paidAt:now}})
  await markSuccess(null)
  return finish('FULFILLED','Order paid; tickets issued; ledger posted.',{type:'TICKET_ISSUED',title:'Your tickets are ready',body:'Payment confirmed for '+order.event.title+'. View your tickets.'})
 },{maxWait:10000,timeout:30000})
 if(result.notice&&result.order.userId)await notifyUser({userId:result.order.userId,...result.notice,link:'#/order/'+result.order.reference}).catch(()=>{})
 if(result.outcome==='FULFILLED'&&result.order.buyerPhone)await queueMessage({channel:'SMS',target:result.order.buyerPhone,userId:result.order.userId,template:'payment_receipt',body:'iEventPlux: Payment received. Ref '+result.order.reference+'. View tickets in My Tickets.',purpose:'TRANSACTIONAL',dedupKey:'receipt:'+orderId+':'+paymentAttemptId}).catch(()=>{})
 return {outcome:result.outcome,detail:result.detail}
}

/** Free RSVP order finalization (no payment, still inventory-controlled). */
export async function fulfilFreeOrder(orderId: string): Promise<{ tickets: number }> {
  const result = await db.$transaction(async (tx) => {
    // Claim the order before touching reservations; simultaneous confirmations
    // of the same free RSVP must never issue duplicate tickets.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`
    if (!locked.length) throw errors.notFound('Order not found.')
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: {
      items: true, reservations: true, event: { include: { org: true } },
    } })
    if (order.totalMinor !== 0 || order.kind !== 'FREE') throw errors.conflict('Order requires payment.')
    if (order.status === 'PAID') return { tickets: 0, userId: null, title: '', reference: order.reference }
    const now = new Date()
    if (order.status !== 'DRAFT' || !order.expiresAt || order.expiresAt <= now) {
      throw errors.conflict('This reservation has expired or is closed. Start a new booking.')
    }
    if (order.event.deletedAt || order.event.org.deletedAt || order.event.org.status !== 'ACTIVE' ||
        !['PUBLISHED', 'LIVE', 'POSTPONED'].includes(order.event.status)) throw errors.conflict('This event is not open for bookings.')
    if (order.event.visibility === 'INVITE_ONLY' && (!order.userId ||
        !(await tx.rsvp.findFirst({ where: { eventId: order.eventId, userId: order.userId, status: 'APPROVED' }, select: { id: true } })))) {
      throw errors.forbidden('A valid invitation is required.')
    }
    const items = [...order.items].sort((a,b)=>a.ticketTypeId.localeCompare(b.ticketTypeId))
    const active = order.reservations.filter(r=>r.status === 'ACTIVE')
    if (!items.length || items.length !== active.length || new Set(items.map(i=>i.ticketTypeId)).size !== items.length) {
      throw errors.conflict('Reservation is incomplete. Start a new booking.')
    }
    for (const item of items) {
      const res = active.find(r=>r.ticketTypeId === item.ticketTypeId)
      if (!res || !Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > 10 || res.qty !== item.qty) {
        throw errors.conflict('Reservation is incomplete. Start a new booking.')
      }
      const claimed = await tx.inventoryReservation.updateMany({ where: {
        id: res.id, orderId, status: 'ACTIVE', expiresAt: { gt: new Date() },
      }, data: { status: 'CONSUMED' } })
      if (claimed.count !== 1) throw errors.conflict('Reservation expired. Start a new booking.')
      const stock = await tx.ticketType.updateMany({ where: {
        id: item.ticketTypeId, eventId: order.eventId, reservedCount: { gte: item.qty },
      }, data: { soldCount: { increment: item.qty }, reservedCount: { decrement: item.qty } } })
      if (stock.count !== 1) throw errors.conflict('Reservation is unavailable. Start a new booking.')
    }
    // Free orders can consume fixed-value discounts. Serialize the final
    // redemption with checkout holds and count historical free redemptions.
    if (order.discountCode) {
      const codes = await tx.$queryRaw<Array<{ id: string; usedCount: number; maxUses: number }>>`
        SELECT "id", "usedCount", "maxUses" FROM "DiscountCode"
        WHERE "eventId" = ${order.eventId} AND "code" = ${order.discountCode} FOR UPDATE
      `
      const code = codes[0]
      const consumed = await tx.order.count({where:{eventId:order.eventId,discountCode:order.discountCode,OR:[
        {paidAt:{not:null}},{status:{in:['PAID','REFUND_PENDING','REFUNDED','PARTIALLY_REFUNDED']}},
      ]}})
      if (!code || !Number.isSafeInteger(code.maxUses) || code.maxUses <= Math.max(code.usedCount, consumed)) {
        throw errors.conflict('This promotion is no longer available. Start a new booking.')
      }
      await tx.discountCode.update({where:{id:code.id},data:{usedCount:{increment:1}}})
    }
    for (const item of items) {
      const tt = await tx.ticketType.findUniqueOrThrow({ where: { id: item.ticketTypeId } })
      for (let i = 0; i < item.qty; i++) {
        await tx.ticket.create({ data: {
          eventId: order.eventId, ticketTypeId: item.ticketTypeId, orderId,
          userId: order.userId, holderName: order.buyerName, holderEmail: order.buyerEmail,
          code: ticketCode(), qrSecret: ticketCode(), status: 'VALID', seatInfo: tt.name,
        } })
      }
    }
    await tx.order.update({where:{id:orderId},data:{status:'PAID',paidAt:new Date()}})
    return { tickets: items.reduce((sum,item)=>sum+item.qty,0), userId: order.userId, title: order.event.title, reference: order.reference }
  })
  if (result.tickets && result.userId) {
    await notifyUser({
      userId: result.userId,
      type: 'TICKET_ISSUED',
      title: 'RSVP confirmed',
      body: `Your free tickets for ${result.title} are ready.`,
      link: `#/order/${result.reference}`,
    }).catch(() => {})
  }
  return { tickets: result.tickets }
}

/**
 * Apply a verified provider outcome to a payment attempt + order.
 * Called from callback processing AND reconciliation (both idempotent paths).
 */
export async function applyProviderOutcome(params: {
  attemptId: string
  outcome: 'SUCCESS' | 'FAILURE' | 'PENDING' | 'UNKNOWN'
  amountMinor: number | null
  providerPaymentId?: string | null
  source: 'CALLBACK' | 'AUTHENTICATED_STATUS' | 'RECONCILE'
}): Promise<FulfilOutcome | { outcome: 'NOOP' | 'PENDING' | 'FAILED'; detail: string }> {
  const attempt = await db.paymentAttempt.findUnique({ where: { id: params.attemptId }, include: { order: true } })
  if (!attempt) return { outcome: 'NOOP', detail: 'Attempt not found.' }
  if(attempt.order&&isQaFinancialRecord(attempt.order))return {outcome:'REJECTED',detail:QA_MONEY_BLOCKED}
  // A public callback is never evidence of real payment. Real attempts must
  // enter via an authenticated provider status read (AUTHENTICATED_STATUS or RECONCILE).
  if (params.source === 'CALLBACK' && attempt.provider !== 'SIMULATOR') {
    return { outcome: 'REJECTED', detail: 'Unverified callback cannot fulfil a real payment.' }
  }
  if (process.env.NODE_ENV === 'production' && attempt.provider === 'SIMULATOR') {
    return { outcome: 'REJECTED', detail: 'Simulator attempts are forbidden in production.' }
  }

  if (params.outcome === 'SUCCESS') {
    if (!confirmedAmountMatches(params.amountMinor, attempt.amountMinor)) {
      await db.paymentAttempt.updateMany({where:{id:attempt.id,status:{notIn:['SUCCESS','REVERSED']}},data:{status:'UNKNOWN',failureReason:'Authenticated amount mismatch.'}})
      return {outcome:'REJECTED',detail:'Amount mismatch — not marking paid.'}
    }
    if(!attempt.orderId)return {outcome:'REJECTED',detail:'Payment is not bound to a ticket order.'}
    return fulfilPaidOrder({orderId:attempt.orderId,paymentAttemptId:attempt.id,amountMinor:attempt.amountMinor,providerPaymentId:params.providerPaymentId,source:params.source})
  }
  if (params.outcome === 'FAILURE') {
    const changed=await db.paymentAttempt.updateMany({where:{id:attempt.id,status:{notIn:['SUCCESS','REVERSED']}},data:{status:'FAILED',failureReason:'Provider reported failure ('+params.source+')',lastStatusAt:new Date()}})
    return changed.count?{outcome:'FAILED',detail:'Provider reported failure.'}:{outcome:'NOOP',detail:'Confirmed receipt remains unchanged.'}
  }

  // PENDING / UNKNOWN stay unresolved — a timeout alone never charges again or erases payments.
  await db.paymentAttempt.update({ where: { id: attempt.id }, data: { lastStatusAt: new Date() } })
  return { outcome: 'PENDING', detail: 'Outcome still unresolved.' }
}

export async function paymentsConfigured(): Promise<boolean> {
  const { resolveSimulatorModes } = await import('../hubtel/credentials')
  // This is the legacy ticket collection route, not subscription availability.
  // Never advertise a real third-party checkout through the custody path.
  return process.env.NODE_ENV!=='production' && !(await resolveSimulatorModes()).paymentsSimulator
}
