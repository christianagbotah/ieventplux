import { db } from '../../lib/db'
import { confirmedAmountMatches } from '../hubtel/security-policy'
import { env } from '../env'
import { errors } from '../api'
import { paymentReference } from '../ids'
import { initiateCheckout } from '../hubtel/payments'
import {isQaFinancialRecord,isQaFixtureId,QA_MONEY_BLOCKED} from '../qa-fixture-policy'

/**
 * Payment orchestration: attempt creation, provider initiation, callback intake.
 * The browser return URL is informational only — payment state changes exclusively
 * through provider callbacks or authenticated reconciliation.
 */

/** Reserve one provider attempt before leaving the database. An ambiguous
 * provider outcome or abandoned browser is not permission to charge again. */
export async function prepareOrderPayment(orderRef:string,userId:string,provider:'HUBTEL'|'SIMULATOR'){
 return db.$transaction(async tx=>{
  const locks=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "Order" WHERE "reference"=${orderRef} FOR UPDATE`
  if(!locks.length)throw errors.notFound('Order not found.')
  const order=await tx.order.findUniqueOrThrow({where:{id:locks[0].id},include:{event:{include:{org:true}},payments:true,items:true,reservations:true}})
  if(!userId||order.userId!==userId)throw errors.notFound('Order not found.')
  if(isQaFinancialRecord(order)||isQaFixtureId(userId))throw errors.forbidden(QA_MONEY_BLOCKED)
  const now=new Date()
  if(order.status!=='PENDING_PAYMENT'||order.kind!=='PAID'||order.totalMinor<=0||order.currency!=='GHS'||!Number.isSafeInteger(order.totalMinor))throw errors.conflict('Payment is not required or available for this order.')
  if(!order.expiresAt||order.expiresAt<=now)throw errors.conflict('Ticket hold expired. Start a new booking. Existing payments require reconciliation.')
  if(order.event.deletedAt||order.event.org.deletedAt||order.event.org.status!=='ACTIVE'||!['PUBLISHED','LIVE','POSTPONED'].includes(order.event.status))throw errors.conflict('This event no longer accepts bookings.')
  if(order.event.visibility==='INVITE_ONLY'&&!await tx.rsvp.findFirst({where:{eventId:order.eventId,userId,status:'APPROVED'},select:{id:true}}))throw errors.forbidden('A valid invitation is required.')
  const active=order.reservations.filter(r=>r.status==='ACTIVE'&&r.expiresAt>now)
  if(!order.items.length||active.length!==order.items.length||order.items.some(i=>!active.some(r=>r.ticketTypeId===i.ticketTypeId&&r.qty===i.qty)))throw errors.conflict('Ticket reservation is incomplete. Start a new booking.')
  const unresolved=order.payments.filter(p=>!['FAILED'].includes(p.status)).sort((a,b)=>b.attemptNo-a.attemptNo)
  if(unresolved.length){
   const latest=unresolved[0]
   if(unresolved.length===1&&['REDIRECTED','PENDING'].includes(latest.status)&&latest.provider===provider&&latest.checkoutUrl&&Date.now()-(latest.redirectedAt??latest.initiatedAt).getTime()<30*60000)return {order,attempt:latest,existing:true as const}
   throw errors.conflict('An earlier payment is unresolved. Check your order or contact finance before paying again.')
  }
  const attemptNo=Math.max(0,...order.payments.map(p=>p.attemptNo))+1
  const attempt=await tx.paymentAttempt.create({data:{orderId:order.id,attemptNo,reference:paymentReference(order.reference,attemptNo),provider,status:'INITIATED',amountMinor:order.totalMinor,currency:order.currency}})
  return {order,attempt,existing:false as const}
 })
}
export async function initiatePaymentForOrder(orderRef:string,userId:string){
 const {resolveHubtelCreds,paymentsSimulatorActive}=await import('../hubtel/credentials')
 const creds=await resolveHubtelCreds()
 const provider=paymentsSimulatorActive(creds)?'SIMULATOR':'HUBTEL'
 if(provider==='HUBTEL'&&(!creds.checkout.clientId||!creds.checkout.clientSecret))throw errors.unavailable('CHECKOUT_UNAVAILABLE','Checkout is unavailable.')
 const {order,attempt,existing}=await prepareOrderPayment(orderRef,userId,provider)
 if(existing)return {attemptId:attempt.id,checkoutUrl:attempt.checkoutUrl!,provider:attempt.provider,existing:true}
 const reference=attempt.reference
 const result=await initiateCheckout({reference,description:'iEventPlux — '+order.event.title,amountMinor:order.totalMinor,currency:order.currency,callbackUrl:env.appUrl+'/api/v1/payments/callback',returnUrl:env.appUrl+'/api/v1/payments/return/'+reference,cancellationUrl:env.appUrl+'/api/v1/payments/return/'+reference+'?cancelled=1',buyerPhone:order.buyerPhone,buyerEmail:order.buyerEmail},creds)
 if(!result.ok){
  await db.paymentAttempt.updateMany({where:{id:attempt.id,status:{in:['INITIATED','PENDING']}},data:{status:'UNKNOWN',failureReason:'Checkout initiation unresolved; reconcile before retry.'}})
  throw errors.unavailable('PAYMENT_INITIATION_FAILED','Checkout could not be confirmed. Check the order before paying again.')
 }
 const checkoutUrl=provider==='SIMULATOR'?'/api/v1/payments/simulator/'+reference:result.checkoutUrl!
 const changed=await db.paymentAttempt.updateMany({where:{id:attempt.id,status:{in:['INITIATED','PENDING']}},data:{checkoutUrl,providerToken:result.token??reference,status:'REDIRECTED',redirectedAt:new Date()}})
 if(changed.count!==1)throw errors.conflict('Payment status changed. Refresh the order.')
 return {attemptId:attempt.id,checkoutUrl,provider,simulated:provider==='SIMULATOR'}
}

/**
 * Callback intake: durable storage + prompt 200 ack. Business effects are
 * processed by the worker (PROCESS_PROVIDER_EVENT) idempotently.
 */
export async function intakeCallback(payload: Record<string, unknown>) {
  const { parseCallback } = await import('../hubtel/payments')
  const parsed = parseCallback(payload as never)

  const attempt = parsed.reference
    ? await db.paymentAttempt.findUnique({ where: { reference: parsed.reference } })
    : null

  if (!attempt) {
    // Unknown reference — stored for forensics, never fulfils anything.
    await db.providerEvent.create({
      data: {
        provider: 'HUBTEL',
        eventType: 'CALLBACK',
        reference: parsed.reference,
        providerPaymentId: parsed.providerPaymentId,
        dedupKey: parsed.dedupKey,
        payload: parsed.redactedPayload,
        status: 'REJECTED',
        errorNote: 'Unknown payment reference',
      },
    }).catch(() => {})
    return { acknowledged: true, result: 'UNKNOWN_REFERENCE' as const }
  }

  // Store the receipt and durable worker job together, including deduplication.
  // A concurrent callback or interruption cannot acknowledge a lost job.
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('provider-event'),hashtext(${parsed.dedupKey}))`
    const existing=await tx.providerEvent.findUnique({where:{dedupKey:parsed.dedupKey}})
    if(existing)return {acknowledged:true,result:'DUPLICATE' as const}
    const event=await tx.providerEvent.create({data:{provider:attempt.provider,eventType:'CALLBACK',reference:parsed.reference,providerPaymentId:parsed.providerPaymentId,dedupKey:parsed.dedupKey,payload:parsed.redactedPayload}})
    await tx.paymentAttempt.update({where:{id:attempt.id},data:{callbackCount:{increment:1}}})
    await tx.paymentAttempt.updateMany({where:{id:attempt.id,status:'INITIATED'},data:{status:'PENDING'}})
    await tx.outboxJob.create({data:{type:'PROCESS_PROVIDER_EVENT',payload:JSON.stringify({providerEventId:event.id})}})
    return {acknowledged:true,result:'STORED' as const}
  })
}

/** Process one stored provider event (worker). Idempotent — supports order AND subscription invoice payments. */
export async function processProviderEvent(providerEventId: string) {
  const pe = await db.providerEvent.findUnique({ where: { id: providerEventId } })
  if (!pe || pe.status === 'PROCESSED') return { skipped: true }
  const attempt = pe.reference ? await db.paymentAttempt.findUnique({ where: { reference: pe.reference } }) : null
  if (!attempt) {
    await db.providerEvent.update({ where: { id: pe.id }, data: { status: 'REJECTED', errorNote: 'No matching attempt' } })
    return { skipped: true }
  }
  let authenticatedProviderPaymentId:string|null=null
  let parsed: { outcome: 'SUCCESS' | 'FAILURE' | 'PENDING' | 'UNKNOWN'; amountMinor: number | null }
  try {
    const raw = JSON.parse(pe.payload) as Record<string, unknown>
    const { parseCallback } = await import('../hubtel/payments')
    const p = parseCallback(raw as never)
    parsed = { outcome: p.outcome, amountMinor: p.amountMinor }
  } catch {
    parsed = { outcome: 'UNKNOWN', amountMinor: null }
  }

  // The public callback endpoint has no cryptographic authentication. For REAL
  // Hubtel attempts, the worker MUST verify the status using our server-side
  // credentials; never issue a ticket or activate a subscription from callback
  // fields alone. Unconfirmed callbacks remain in the audit log and the
  // reconciliation sweep will retry even when callbackCount > 0.
  if (attempt.provider === 'HUBTEL') {
    const { checkTransactionStatus } = await import('../hubtel/payments')
    const verified = await checkTransactionStatus(attempt.reference, attempt.providerToken)
    if (!verified.ok || verified.outcome === 'PENDING' || verified.outcome === 'UNKNOWN') {
      await db.providerEvent.update({
        where: { id: pe.id },
        data: { status: 'PROCESSED', processedAt: new Date(), errorNote: 'Untrusted callback deferred: no authoritative provider outcome. Reconciliation required.' },
      })
      return { outcome: 'AWAITING_AUTHENTICATED_STATUS' }
    }
    if (verified.outcome === 'SUCCESS' && !confirmedAmountMatches(verified.amountMinor, attempt.amountMinor)) {
      await db.providerEvent.update({
        where: { id: pe.id },
        data: { status: 'REJECTED', errorNote: 'Authenticated status lacked an exact matching amount. No fulfilment.' },
      })
      return { outcome: 'REJECTED_PROVIDER_AMOUNT' }
    }
    authenticatedProviderPaymentId=verified.providerPaymentId??null
    parsed = { outcome: verified.outcome, amountMinor: verified.amountMinor }
  } else if (process.env.NODE_ENV === 'production') {
    await db.providerEvent.update({
      where: { id: pe.id },
      data: { status: 'REJECTED', errorNote: 'Simulator callback rejected in production.' },
    })
    return { outcome: 'SIMULATOR_REJECTED' }
  }

  // Subscription invoice payments (no order attached).
  if (!attempt.orderId) {
    const result = await applySubscriptionPayment({ attemptId: attempt.id, outcome: parsed.outcome, amountMinor: parsed.amountMinor, providerPaymentId: pe.providerPaymentId })
    await db.providerEvent.update({ where: { id: pe.id }, data: { status: 'PROCESSED', processedAt: new Date() } })
    return { outcome: result }
  }

  const { applyProviderOutcome } = await import('./fulfilment')
  const outcome = await applyProviderOutcome({
    attemptId: attempt.id,
    outcome: parsed.outcome,
    amountMinor: parsed.amountMinor,
    providerPaymentId: attempt.provider==='HUBTEL'?authenticatedProviderPaymentId:pe.providerPaymentId,
    source: attempt.provider === 'HUBTEL' ? 'AUTHENTICATED_STATUS' : 'CALLBACK',
  })
  await db.providerEvent.update({ where: { id: pe.id }, data: { status: 'PROCESSED', processedAt: new Date() } })
  return { outcome }
}

/** Subscription payment fulfilment (idempotent). */
export async function applySubscriptionPayment(params: {
  attemptId: string
  outcome: 'SUCCESS' | 'FAILURE' | 'PENDING' | 'UNKNOWN'
  amountMinor: number | null
  providerPaymentId?: string | null
}): Promise<'ACTIVATED' | 'FAILED' | 'PENDING' | 'REJECTED'> {
  const attempt = await db.paymentAttempt.findUnique({ where: { id: params.attemptId }, include: { order: true } })
  if (!attempt?.invoiceId) return 'FAILED'
  const invoice = await db.invoice.findUnique({ where: { id: attempt.invoiceId }, include: { subscription: true, org: true } })
  if (!invoice) return 'FAILED'

  if (params.outcome === 'SUCCESS') {
    if (!confirmedAmountMatches(params.amountMinor, attempt.amountMinor)) {
      await db.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'UNKNOWN', failureReason: 'Amount mismatch' } })
      return 'REJECTED'
    }
    if (attempt.status === 'SUCCESS') return 'PENDING' // already processed
    await db.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'SUCCESS', verifiedAt: new Date(), providerPaymentId: params.providerPaymentId ?? null } })
    if (invoice.status !== 'PAID') {
      await db.invoice.update({ where: { id: invoice.id }, data: { status: 'PAID', paidAt: new Date() } })
      const { activateSubscription } = await import('./subscriptions')
      await activateSubscription(invoice.orgId, invoice.subscription?.planId ?? '', undefined)
      const { ensureOrgAccounts, ensurePlatformAccounts, postJournal } = await import('../ledger')
      await ensureOrgAccounts(invoice.orgId)
      await ensurePlatformAccounts()
      await postJournal({
        idempotencyKey: `subscription-payment:${attempt.id}`,
        orgId: invoice.orgId,
        refType: 'SUBSCRIPTION',
        refId: invoice.id,
        memo: `Subscription payment ${invoice.number}`,
        createdBy: 'system:subscription',
        lines: [
          { accountCode: 'collections', orgScoped: false, direction: 'DEBIT', amountMinor: attempt.amountMinor },
          { accountCode: 'subscriptions_revenue', orgScoped: false, direction: 'CREDIT', amountMinor: attempt.amountMinor },
        ],
      })
      const { notifyUser } = await import('./notify')
      const org = await db.organization.findUnique({ where: { id: invoice.orgId } })
      if (org) {
        await notifyUser({ userId: org.ownerId, type: 'SUBSCRIPTION', title: 'Subscription active', body: 'Your plan is now active.', link: '#/organizer?tab=billing' }).catch(() => {})
      }
    }
    return 'ACTIVATED'
  }
  if (params.outcome === 'FAILURE') {
    await db.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'FAILED', failureReason: 'Provider reported failure' } })
    return 'FAILED'
  }
  return 'PENDING'
}

/** Reconciliation sweep (documented ≥5-minute status-check rule). */
export async function reconcilePayments() {
  const settings = (await import('../settings')).DEFAULT_SETTINGS
  const cutoff = new Date(Date.now() - settings.reconcileAfterMinutes * 60_000)
  const candidates = await db.paymentAttempt.findMany({
    where: {
      status: { in: ['INITIATED','REDIRECTED','PENDING','UNKNOWN','EXPIRED'] },
      initiatedAt: { lt: cutoff },
      reconcileCheckCount: { lt: settings.maxReconcileChecks },
      // Callback receipt is not proof of payment; pending real attempts still need polling.
    },
    take: 25,
  })
  const results: { reference: string; outcome: string }[] = []
  for (const attempt of candidates) {
    const { checkTransactionStatus } = await import('../hubtel/payments')
    const status = await checkTransactionStatus(attempt.reference, attempt.providerToken)
    await db.paymentAttempt.update({
      where: { id: attempt.id },
      data: { reconcileCheckCount: { increment: 1 }, lastReconciledAt: new Date() },
    })
    if (!status.ok || status.outcome === 'PENDING' || status.outcome === 'UNKNOWN') {
      if (attempt.reconcileCheckCount + 1 >= settings.maxReconcileChecks && status.outcome !== 'SUCCESS') {
        // Still unresolved after bounded checks → mark UNKNOWN and surface in the ops queue.
        await db.paymentAttempt.updateMany({ where: { id: attempt.id,status:{notIn:['SUCCESS','REVERSED']} }, data: { status: 'UNKNOWN', failureReason: 'Unresolved after maximum reconciliation checks' } })
        results.push({ reference: attempt.reference, outcome: 'UNKNOWN' })
      } else {
        results.push({ reference: attempt.reference, outcome: 'STILL_PENDING' })
      }
      continue
    }
    if (status.outcome === 'SUCCESS' && !confirmedAmountMatches(status.amountMinor, attempt.amountMinor)) {
      await db.paymentAttempt.updateMany({
        where: { id: attempt.id,status:{notIn:['SUCCESS','REVERSED']} },
        data: { status: 'UNKNOWN', failureReason: 'Authenticated payment status had missing or mismatched amount.' },
      })
      results.push({ reference: attempt.reference, outcome: 'REJECTED_PROVIDER_AMOUNT' })
      continue
    }
    const { applyProviderOutcome } = await import('./fulfilment')
    const applied = await applyProviderOutcome({
      attemptId: attempt.id,
      outcome: status.outcome,
      amountMinor: status.amountMinor,
      providerPaymentId: status.providerPaymentId,
      source: 'RECONCILE',
    })
    results.push({ reference: attempt.reference, outcome: applied.outcome })
  }
  return { checked: candidates.length, results }
}
