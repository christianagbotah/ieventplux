import { db } from '../../lib/db'
import { errors } from '../api'
import { postJournal, ensureOrgAccounts, ensurePlatformAccounts, postResolvedJournal } from '../ledger'
import { notifyUser } from './notify'
import {isQaFinancialRecord,isQaFixtureId,QA_MONEY_BLOCKED} from '../qa-fixture-policy'

/**
 * Refunds & payouts.
 *
 * Hubtel's currently documented refund capability covers full-order mobile-money
 * refunds with eligibility limits. Partial/card refunds are NOT advertised —
 * unsupported requests become clearly-labelled MANUAL_TRACKED cases with
 * evidence, never fake money movement. See docs/PAYMENTS_AND_SETTLEMENTS.md.
 */

export async function requestRefund(params: {
  orderId: string; requestedBy: string; reason: string; ticketIds?: string[]
  scope: { kind: 'organization'; orgId: string } | { kind: 'buyer'; userId: string }
}) {
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id"=${params.orderId} FOR UPDATE`
    const scopeWhere=params.scope.kind==='organization'?{orgId:params.scope.orgId}:{userId:params.scope.userId}
    const order=await tx.order.findFirst({where:{id:params.orderId,...scopeWhere},include:{tickets:true}})
    if(!order)throw errors.notFound('Order not found.')
    if(isQaFinancialRecord(order)||isQaFixtureId(params.requestedBy))throw errors.forbidden(QA_MONEY_BLOCKED)
    if(order.status!=='PAID'||order.kind!=='PAID'||order.totalMinor<=0)throw errors.conflict('Only settled paid orders qualify for a full refund.')
    if(await tx.refundCase.findFirst({where:{orderId:order.id,status:{in:['REQUESTED','APPROVED','PROCESSED','MANUAL_TRACKED']}}}))throw errors.conflict('A refund case already exists for this order.')
    if(await tx.ledgerJournal.findFirst({where:{refId:order.id,idempotencyKey:{startsWith:'order-receipt-review:'}}}))throw errors.conflict('Receipt requires finance reconciliation.')
    const ids=order.tickets.map(t=>t.id).sort()
    if(!ids.length||order.tickets.some(t=>t.status!=='VALID')||(params.ticketIds&&JSON.stringify([...new Set(params.ticketIds)].sort())!==JSON.stringify(ids)))throw errors.conflict('Used, transferred or partial tickets require separate manual review.')
    const refundCase=await tx.refundCase.create({data:{orderId:order.id,requestedBy:params.requestedBy,type:'FULL',amountMinor:order.totalMinor,status:'REQUESTED',reason:params.reason.slice(0,500),ticketIds:JSON.stringify(ids)}})
    await tx.order.update({where:{id:order.id},data:{status:'REFUND_PENDING'}})
    return refundCase
  })
}

/** Only the isolated simulator may reverse money automatically. Real refunds
 * remain explicitly manual, with no entitlement or ledger change until evidence. */
export async function processRefund(refundCaseId:string,actorId:string){
 const {resolveSimulatorModes}=await import('../hubtel/credentials')
 const simulator=process.env.NODE_ENV!=='production'&&(await resolveSimulatorModes()).paymentsSimulator
 const result=await db.$transaction(async tx=>{
  const seed=await tx.refundCase.findUnique({where:{id:refundCaseId},select:{orderId:true}})
  if(!seed)throw errors.notFound('Refund case not found.')
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id"=${seed.orderId} FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "RefundCase" WHERE "id"=${refundCaseId} FOR UPDATE`
  const rc=await tx.refundCase.findUniqueOrThrow({where:{id:refundCaseId},include:{order:{include:{event:{select:{title:true}}}}}})
  if(isQaFinancialRecord(rc.order)||isQaFixtureId(actorId))throw errors.forbidden(QA_MONEY_BLOCKED)
  if(rc.status==='PROCESSED')return {status:'PROCESSED' as const,journalId:rc.journalId,notify:false,order:rc.order}
  if(rc.status==='MANUAL_TRACKED')return {status:'MANUAL_TRACKED' as const,journalId:null,notify:false,order:rc.order}
  if(rc.status!=='APPROVED'||rc.order.status!=='REFUND_PENDING')throw errors.conflict('Only an approved pending refund can be processed.')
  if(await tx.ledgerJournal.findFirst({where:{refId:rc.orderId,idempotencyKey:{startsWith:'order-receipt-review:'}}}))throw errors.conflict('Unallocated receipt requires independent finance reconciliation.')
  const sales=await tx.ledgerJournal.findMany({where:{refType:'ORDER_PAYMENT',refId:rc.orderId},include:{entries:true},take:2})
  const original=sales[0]
  if(sales.length!==1||!original||original.status!=='POSTED'||rc.type!=='FULL'||rc.amountMinor!==rc.order.totalMinor||original.entries.filter(e=>e.direction==='DEBIT').reduce((n,e)=>n+e.amountMinor,0)!==rc.amountMinor)throw errors.conflict('Receipt or refund amount requires independent reconciliation.')
  const attempts=await tx.paymentAttempt.findMany({where:{orderId:rc.orderId,status:'SUCCESS'},take:2})
  if(attempts.length!==1||original.idempotencyKey!=='order-payment:'+rc.orderId+':'+attempts[0].id)throw errors.conflict('Payment evidence is ambiguous.')
  // Real money cannot be refunded by a development simulator, even if
  // provider configuration changed since the original payment.
  if(!simulator||attempts[0].provider!=='SIMULATOR'){
   await tx.refundCase.update({where:{id:rc.id},data:{status:'MANUAL_TRACKED',resolutionNote:'Provider refund requires independent verified evidence. No refund or ticket change has been executed.'}})
   return {status:'MANUAL_TRACKED' as const,journalId:null,notify:false,order:rc.order}
  }
  await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "orderId"=${rc.orderId} ORDER BY "id" FOR UPDATE`
  const tickets=await tx.ticket.findMany({where:{orderId:rc.orderId}})
  const ids:unknown=JSON.parse(rc.ticketIds||'[]')
  if(!Array.isArray(ids)||!tickets.length||tickets.some(t=>t.status!=='VALID')||JSON.stringify([...ids].sort())!==JSON.stringify(tickets.map(t=>t.id).sort()))throw errors.conflict('Ticket status changed; manual review required.')
  const changed=await tx.ticket.updateMany({where:{orderId:rc.orderId,id:{in:tickets.map(t=>t.id)},status:'VALID'},data:{status:'REFUNDED'}})
  if(changed.count!==tickets.length)throw errors.conflict('Ticket status changed; manual review required.')
  const quantities=new Map<string,number>()
  for(const ticket of tickets)quantities.set(ticket.ticketTypeId,(quantities.get(ticket.ticketTypeId)??0)+1)
  for(const [id,qty] of [...quantities].sort(([a],[b])=>a.localeCompare(b))){
   const stock=await tx.ticketType.updateMany({where:{id,eventId:rc.order.eventId,soldCount:{gte:qty}},data:{soldCount:{decrement:qty}}})
   if(stock.count!==1)throw errors.conflict('Ticket stock requires reconciliation.')
  }
  const journal=await postResolvedJournal(tx,{idempotencyKey:'refund:'+rc.id,orgId:original.orgId,refType:'REFUND',refId:rc.id,memo:'Refund for order '+rc.order.reference,createdBy:actorId,lines:original.entries.map(e=>{
   if(e.direction!=='DEBIT'&&e.direction!=='CREDIT')throw new Error('Invalid original ledger direction.')
   return {accountId:e.accountId,direction:e.direction==='DEBIT'?'CREDIT' as const:'DEBIT' as const,amountMinor:e.amountMinor}
  })})
  if(journal.replay)throw errors.conflict('Existing reversal requires reconciliation.')
  await tx.ledgerJournal.update({where:{id:original.id},data:{status:'REVERSED',reversedBy:journal.journalId}})
  await tx.refundCase.update({where:{id:rc.id},data:{status:'PROCESSED',processedAt:new Date(),providerRefundId:'SIMRF-'+rc.id,journalId:journal.journalId}})
  await tx.order.update({where:{id:rc.orderId},data:{status:'REFUNDED'}})
  await tx.outboxJob.create({data:{type:'WAITLIST_PROMOTE',payload:JSON.stringify({eventId:rc.order.eventId})}})
  return {status:'PROCESSED' as const,journalId:journal.journalId,notify:true,order:rc.order}
 },{maxWait:10000,timeout:30000})
 if(result.notify&&result.order.userId)await notifyUser({userId:result.order.userId,type:'REFUND_PROCESSED',title:'Simulator refund processed',body:'Your development simulator refund was recorded. No real money moved.',link:'#/order/'+result.order.reference}).catch(()=>{})
 return {status:result.status,journalId:result.journalId}
}

export async function approveRefund(refundCaseId:string,actorId:string){
 void actorId
 const rc=await db.refundCase.findUnique({where:{id:refundCaseId},include:{order:true}})
 if(!rc)throw errors.notFound('Refund case not found.')
 const changed=await db.refundCase.updateMany({where:{id:rc.id,status:'REQUESTED',order:{status:'REFUND_PENDING'}},data:{status:'APPROVED'}})
 if(changed.count!==1)throw errors.conflict('Only a requested pending case can be approved.')
 if(rc.order.userId)await notifyUser({userId:rc.order.userId,type:'REFUND_APPROVED',title:'Refund approved',body:'Your request is approved for finance review. Money has not yet been refunded.',link:'#/order/'+rc.order.reference}).catch(()=>{})
 return {approved:true,refundCaseId:rc.id}
}
export async function rejectRefund(refundCaseId:string,actorId:string,note:string){
 void actorId
 const cleanNote=note.trim().slice(0,300)
 if(cleanNote.length<10)throw errors.badRequest('Give the buyer a truthful reason (at least 10 characters).')
 const result=await db.$transaction(async tx=>{
  const seed=await tx.refundCase.findUnique({where:{id:refundCaseId}})
  if(!seed)throw errors.notFound('Refund case not found.')
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id"=${seed.orderId} FOR UPDATE`
  const rc=await tx.refundCase.findUniqueOrThrow({where:{id:refundCaseId},include:{order:true}})
  if(rc.order.status!=='REFUND_PENDING')throw errors.conflict('Order is not awaiting refund.')
  const changed=await tx.refundCase.updateMany({where:{id:rc.id,status:{in:['REQUESTED','APPROVED']}},data:{status:'REJECTED',resolutionNote:cleanNote}})
  if(changed.count!==1)throw errors.conflict('Refund case is already closed.')
  const prior=await tx.refundCase.aggregate({where:{orderId:rc.orderId,status:'PROCESSED'},_sum:{amountMinor:true}})
  const restoreStatus=rc.order.exceptionReason?'EXCEPTION_REVIEW':(prior._sum.amountMinor??0)>0?'PARTIALLY_REFUNDED':'PAID'
  await tx.order.update({where:{id:rc.orderId},data:{status:restoreStatus}})
  return {rc,restoreStatus}
 })
 if(result.rc.order.userId)await notifyUser({userId:result.rc.order.userId,type:'REFUND_REJECTED',title:'Refund declined',body:cleanNote,link:'#/order/'+result.rc.order.reference}).catch(()=>{})
 return {rejected:true,orderStatus:result.restoreStatus,refundCaseId}
}

// ── Payouts ────────────────────────────────────────────────────────────────

export async function requestPayout(params: { orgId: string; requestedBy: string; amountMinor: number; destination: { momoNumber: string; recipientName: string } }) {
  if(isQaFixtureId(params.orgId)||isQaFixtureId(params.requestedBy))throw errors.forbidden(QA_MONEY_BLOCKED)
  const { orgFinanceSummary } = await import('../ledger')
  const summary = await orgFinanceSummary(params.orgId)
  if (params.amountMinor <= 0) throw errors.badRequest('Payout amount must be positive.')
  if (params.amountMinor > summary.availablePayoutMinor) {
    throw errors.conflict(`Payout exceeds available balance (${summary.availablePayoutMinor} minor units available).`)
  }
  const payout = await db.payout.create({
    data: {
      orgId: params.orgId,
      requestedBy: params.requestedBy,
      amountMinor: params.amountMinor,
      destination: JSON.stringify({ momoNumber: params.destination.momoNumber, recipientName: params.destination.recipientName }),
      status: 'REQUESTED',
    },
  })
  return payout
}

export async function approvePayout(payoutId: string, approverId: string) {
  const payout = await db.payout.findUnique({ where: { id: payoutId } })
  if (!payout) throw errors.notFound('Payout not found.')
  if (payout.status !== 'REQUESTED') throw errors.conflict('Payout is not awaiting approval.')
  // Hold the funds while the payout is in flight.
  await db.settlementHold.create({ data: { orgId: payout.orgId, reason: `Payout ${payout.id} in flight`, amountMinor: payout.amountMinor } })
  await db.payout.update({ where: { id: payout.id }, data: { status: 'APPROVED', approvedBy: approverId } })
}

export async function submitPayout(payoutId: string) {
  const payout = await db.payout.findUnique({ where: { id: payoutId } })
  if (!payout) throw errors.notFound('Payout not found.')
  if(isQaFixtureId(payout.orgId)||isQaFixtureId(payout.requestedBy))throw errors.forbidden(QA_MONEY_BLOCKED)
  if (payout.status !== 'APPROVED') throw errors.conflict('Payout must be approved before submission.')
  const { submitPayout: providerSubmit } = await import('../hubtel/payments')
  const destination = JSON.parse(payout.destination || '{}') as { momoNumber: string; recipientName: string }
  const result = await providerSubmit({
    reference: payout.id,
    amountMinor: payout.amountMinor,
    momoNumber: destination.momoNumber ?? '',
    recipientName: destination.recipientName ?? '',
    currency: payout.currency,
  })
  if (!result.ok) {
    // Blocked (no credentials/contract): stays APPROVED with the blocker recorded. Never retried with a fresh reference.
    await db.payout.update({ where: { id: payout.id }, data: { failureReason: result.error } })
    return { submitted: false, error: result.error }
  }
  await ensureOrgAccounts(payout.orgId)
  await ensurePlatformAccounts()
  const journal = await postJournal({
    idempotencyKey: `payout:${payout.id}`,
    orgId: payout.orgId,
    refType: 'PAYOUT',
    refId: payout.id,
    memo: `Organizer payout ${payout.id}`,
    createdBy: 'system:payout',
    lines: [
      { accountCode: 'organizer_payable', orgScoped: true, direction: 'DEBIT', amountMinor: payout.amountMinor },
      { accountCode: 'payouts_clearing', orgScoped: false, direction: 'CREDIT', amountMinor: payout.amountMinor },
    ],
  })
  await db.payout.update({
    where: { id: payout.id },
    data: { status: 'SUBMITTED', submittedAt: new Date(), providerRef: result.providerRef, journalId: journal?.journalId },
  })
  return { submitted: true }
}

export async function markPayoutPaid(payoutId: string) {
  const payout = await db.payout.findUnique({ where: { id: payoutId } })
  if (!payout || payout.status !== 'SUBMITTED') throw errors.conflict('Payout is not submitted.')
  await db.payout.update({ where: { id: payout.id }, data: { status: 'PAID', reconciledAt: new Date() } })
  // Release the in-flight hold.
  await db.settlementHold.updateMany({ where: { orgId: payout.orgId, reason: `Payout ${payout.id} in flight`, releasedAt: null }, data: { releasedAt: new Date() } })
}

/**
 * Round 15: organizer-facing notification for automatic payout transitions
 * (status poll). Used by the worker so the org owner learns the transfer
 * landed or failed without watching the finance tab.
 */
export async function notifyOrgOwnerPayout(payoutId: string, outcome: 'paid' | 'failed') {
  const payout = await db.payout.findUnique({ where: { id: payoutId }, include: { org: { select: { ownerId: true, name: true } } } })
  if (!payout?.org) return
  await notifyUser({
    userId: payout.org.ownerId,
    type: outcome === 'paid' ? 'PAYOUT_PAID' : 'PAYOUT_FAILED',
    title: outcome === 'paid' ? 'Payout landed' : 'Payout failed',
    body:
      outcome === 'paid'
        ? `Your payout of ${(payout.amountMinor / 100).toFixed(2)} ${payout.currency} has been sent to your mobile money wallet.`
        : `Your payout of ${(payout.amountMinor / 100).toFixed(2)} ${payout.currency} failed at the provider${payout.failureReason ? `: ${payout.failureReason}` : '.'} The funds are back in your available balance — Finance can retry.`,
    link: '#/organizer?tab=finance',
  })
}

export async function failPayout(payoutId: string, reason: string) {
  const payout = await db.payout.findUnique({ where: { id: payoutId } })
  if (!payout || !['SUBMITTED'].includes(payout.status)) throw errors.conflict('Payout is not submitted.')
  // Reversal journal returns the money to organizer_payable; retry uses the SAME payout reference.
  if (payout.journalId) {
    const { postJournalByAccountIds } = await import('../ledger')
    const original = await db.ledgerJournal.findUnique({ where: { id: payout.journalId }, include: { entries: true } })
    if (original) {
      const reversal = await postJournalByAccountIds({
        idempotencyKey: `payout-reversal:${payout.id}`,
        orgId: payout.orgId,
        refType: 'PAYOUT_REVERSAL',
        refId: payout.id,
        memo: `Failed payout reversal ${payout.id}`,
        createdBy: 'system:payout',
        lines: original.entries.map((e) => ({
          accountId: e.accountId,
          direction: e.direction === 'DEBIT' ? ('CREDIT' as const) : ('DEBIT' as const),
          amountMinor: e.amountMinor,
        })),
      })
      await db.payout.update({ where: { id: payout.id }, data: { status: 'FAILED', failureReason: reason, reversalJournalId: reversal?.journalId } })
      await db.settlementHold.updateMany({ where: { orgId: payout.orgId, reason: `Payout ${payout.id} in flight`, releasedAt: null }, data: { releasedAt: new Date() } })
      return
    }
  }
  await db.payout.update({ where: { id: payout.id }, data: { status: 'FAILED', failureReason: reason } })
  await db.settlementHold.updateMany({ where: { orgId: payout.orgId, reason: `Payout ${payout.id} in flight`, releasedAt: null }, data: { releasedAt: new Date() } })
}
