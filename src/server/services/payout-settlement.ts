import {legacySellerPayoutAllowed,DIRECT_PAYOUT_DISABLED} from '../platform-payment-routing'
import {db} from '../../lib/db'
import type {Prisma} from '@prisma/client'
import {errors} from '../api'
import {postJournalInTransaction,postResolvedJournal} from '../ledger'
import {isQaFixtureId,QA_MONEY_BLOCKED} from '../qa-fixture-policy'

const heldReason=(id:string)=>'Payout '+id+' in flight'
const positiveMinor=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<=2_000_000_000

/** Under the organization lock, reserve against actual posted payable, not
 * gross sales. Pending refunds and all unallocated/legacy payout states must
 * be reconciled before more funds leave the account. */
async function available(tx:Prisma.TransactionClient,orgId:string,excludePayoutId?:string){
 const org=await tx.organization.findUnique({where:{id:orgId}})
 if(!org||org.deletedAt||org.status!=='ACTIVE')throw errors.forbidden('An active organization is required.')
 const account=await tx.ledgerAccount.findUnique({where:{orgId_code:{orgId,code:'organizer_payable'}}})
 if(!account)return 0
 if(account.type!=='LIABILITY'||account.currency!=='GHS')throw errors.conflict('Payable account needs reconciliation.')
 const totals=await tx.ledgerEntry.groupBy({by:['direction'],where:{accountId:account.id},_sum:{amountMinor:true}})
 const payable=(totals.find(r=>r.direction==='CREDIT')?._sum.amountMinor??0)-(totals.find(r=>r.direction==='DEBIT')?._sum.amountMinor??0)
 const holds=await tx.settlementHold.findMany({where:{orgId,releasedAt:null}})
 const payouts=await tx.payout.findMany({where:{orgId,status:{in:['REQUESTED','APPROVED','SUBMITTED','UNKNOWN']}}})
 const pendingRefunds=await tx.refundCase.count({where:{order:{orgId},status:{in:['REQUESTED','APPROVED','MANUAL_TRACKED']}}})
 if(pendingRefunds)throw errors.conflict('Resolve outstanding refund liabilities before requesting or submitting another payout.')
 let reserved=0
 for(const hold of holds){
  if(excludePayoutId&&hold.reason===heldReason(excludePayoutId))continue
  if(!positiveMinor(hold.amountMinor))throw errors.conflict('Settlement hold needs reconciliation.')
  reserved+=hold.amountMinor
 }
 for(const payout of payouts){
  if(payout.id===excludePayoutId)continue
  if(!positiveMinor(payout.amountMinor)||payout.currency!=='GHS')throw errors.conflict('Payout needs reconciliation.')
  // Legacy requests did not have a hold. Account for them until approved.
  if(!payout.journalId&&!holds.some(h=>h.reason===heldReason(payout.id)))reserved+=payout.amountMinor
  if(payout.status==='UNKNOWN'&&!payout.journalId)throw errors.conflict('An unresolved payout needs reconciliation.')
 }
 return Math.max(0,payable-reserved)
}

export async function requestPayout(params:{orgId:string;requestedBy:string;amountMinor:number;destination:{momoNumber:string;recipientName:string}}){
 if(!legacySellerPayoutAllowed(process.env.NODE_ENV))throw errors.unavailable('DIRECT_SETTLEMENT_REQUIRED',DIRECT_PAYOUT_DISABLED)
 if(isQaFixtureId(params.orgId)||isQaFixtureId(params.requestedBy))throw errors.forbidden(QA_MONEY_BLOCKED)
 if(!positiveMinor(params.amountMinor))throw errors.badRequest('Payout amount must be a positive integer in minor units.')
 const momoNumber=params.destination.momoNumber.trim(),recipientName=params.destination.recipientName.trim()
 if(!/^\+?[0-9]{10,15}$/.test(momoNumber)||!recipientName||recipientName.length>100)throw errors.badRequest('Enter a valid payout recipient and mobile number.')
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${params.orgId} FOR UPDATE`
  const balance=await available(tx,params.orgId)
  if(params.amountMinor>balance)throw errors.conflict('Payout exceeds available balance.')
  const payout=await tx.payout.create({data:{orgId:params.orgId,requestedBy:params.requestedBy,amountMinor:params.amountMinor,destination:JSON.stringify({momoNumber,recipientName}),status:'REQUESTED'}})
  await tx.settlementHold.create({data:{orgId:payout.orgId,reason:heldReason(payout.id),amountMinor:payout.amountMinor}})
  return payout
 })
}

export async function approvePayout(payoutId:string,approverId:string){
 if(!legacySellerPayoutAllowed(process.env.NODE_ENV))throw errors.unavailable('DIRECT_SETTLEMENT_REQUIRED',DIRECT_PAYOUT_DISABLED)
 return db.$transaction(async tx=>{
  const seed=await tx.payout.findUnique({where:{id:payoutId}})
  if(!seed)throw errors.notFound('Payout not found.')
  await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${seed.orgId} FOR UPDATE`
  const payout=await tx.payout.findUniqueOrThrow({where:{id:payoutId}})
  if(isQaFixtureId(payout.orgId)||isQaFixtureId(payout.requestedBy)||isQaFixtureId(approverId))throw errors.forbidden(QA_MONEY_BLOCKED)
  if(payout.status!=='REQUESTED'||payout.requestedBy===approverId)throw errors.conflict('Payout requires a distinct approving finance officer and an open request.')
  if(payout.amountMinor>await available(tx,payout.orgId,payout.id))throw errors.conflict('Payout exceeds available balance.')
  const holds=await tx.settlementHold.findMany({where:{orgId:payout.orgId,reason:heldReason(payout.id),releasedAt:null}})
  if(holds.length>1||holds.some(h=>h.amountMinor!==payout.amountMinor))throw errors.conflict('Payout holds require reconciliation.')
  if(!holds.length)await tx.settlementHold.create({data:{orgId:payout.orgId,reason:heldReason(payout.id),amountMinor:payout.amountMinor}})
  return tx.payout.update({where:{id:payoutId},data:{status:'APPROVED',approvedBy:approverId}})
 })
}

/** The real Send Money contract has not been certified. Do not dispatch a
 * transfer merely because credentials have been supplied. The existing
 * development simulator remains available without external money movement. */
export async function submitPayout(payoutId:string){
 if(!legacySellerPayoutAllowed(process.env.NODE_ENV))throw errors.unavailable('DIRECT_SETTLEMENT_REQUIRED',DIRECT_PAYOUT_DISABLED)
 const {resolveSimulatorModes}=await import('../hubtel/credentials')
 const simulator=process.env.NODE_ENV!=='production'&&(await resolveSimulatorModes()).paymentsSimulator
 return db.$transaction(async tx=>{
  const seed=await tx.payout.findUnique({where:{id:payoutId}})
  if(!seed)throw errors.notFound('Payout not found.')
  await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${seed.orgId} FOR UPDATE`
  const payout=await tx.payout.findUniqueOrThrow({where:{id:payoutId}})
  if(isQaFixtureId(payout.orgId)||isQaFixtureId(payout.requestedBy))throw errors.forbidden(QA_MONEY_BLOCKED)
  if(payout.status==='SUBMITTED'&&payout.providerRef==='SIM-'+payout.id&&payout.journalId&&simulator)return {submitted:true,existing:true}
  if(payout.status!=='APPROVED'||!payout.approvedBy||payout.approvedBy===payout.requestedBy)throw errors.conflict('Payout requires approval.')
  if(!simulator){
   const error='PAYOUTS_BLOCKED: independent Send Money contract and settlement evidence required. No transfer dispatched.'
   await tx.payout.update({where:{id:payoutId},data:{failureReason:error}})
   return {submitted:false,error}
  }
  if(payout.amountMinor>await available(tx,payout.orgId,payout.id))throw errors.conflict('Payout exceeds available balance.')
  const hold=await tx.settlementHold.findMany({where:{orgId:payout.orgId,reason:heldReason(payout.id),releasedAt:null}})
  if(hold.length!==1||hold[0].amountMinor!==payout.amountMinor||payout.journalId)throw errors.conflict('Payout hold requires reconciliation.')
  const journal=await postJournalInTransaction(tx,{idempotencyKey:'payout:'+payout.id,orgId:payout.orgId,refType:'PAYOUT',refId:payout.id,memo:'Simulator payout '+payout.id,createdBy:'system:payout',lines:[
   {accountCode:'organizer_payable',orgScoped:true,direction:'DEBIT',amountMinor:payout.amountMinor},
   {accountCode:'payouts_clearing',orgScoped:false,direction:'CREDIT',amountMinor:payout.amountMinor},
  ]})
  if(journal.replay)throw errors.conflict('Existing payout journal requires reconciliation.')
  await tx.settlementHold.update({where:{id:hold[0].id},data:{releasedAt:new Date(),releasedJournalId:journal.journalId}})
  await tx.payout.update({where:{id:payout.id},data:{status:'SUBMITTED',submittedAt:new Date(),providerRef:'SIM-'+payout.id,journalId:journal.journalId,failureReason:null}})
  return {submitted:true}
 },{maxWait:10000,timeout:30000})
}

async function settlePayout(payoutId:string,outcome:'PAID'|'FAILED',reason:string){
 return db.$transaction(async tx=>{
  const seed=await tx.payout.findUnique({where:{id:payoutId}})
  if(!seed)throw errors.notFound('Payout not found.')
  await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${seed.orgId} FOR UPDATE`
  const payout=await tx.payout.findUniqueOrThrow({where:{id:payoutId}})
  if(process.env.NODE_ENV==='production'||payout.providerRef!=='SIM-'+payout.id)throw errors.conflict('Real payout requires independent authenticated settlement evidence.')
  if(payout.status===outcome)return {changed:false}
  if(payout.status!=='SUBMITTED'||!payout.journalId)throw errors.conflict('Payout is not submitted with a journal.')
  const original=await tx.ledgerJournal.findUnique({where:{id:payout.journalId},include:{entries:true}})
  if(!original||original.status!=='POSTED'||original.idempotencyKey!=='payout:'+payout.id||original.refId!==payout.id||original.orgId!==payout.orgId||original.entries.filter(e=>e.direction==='DEBIT').reduce((n,e)=>n+e.amountMinor,0)!==payout.amountMinor)throw errors.conflict('Payout journal needs reconciliation.')
  const journal=outcome==='PAID'?await postJournalInTransaction(tx,{idempotencyKey:'payout-settlement:'+payout.id,orgId:payout.orgId,refType:'PAYOUT',refId:payout.id,memo:'Simulator payout completion '+payout.id,createdBy:'system:payout',lines:[
   {accountCode:'payouts_clearing',orgScoped:false,direction:'DEBIT',amountMinor:payout.amountMinor},
   {accountCode:'collections',orgScoped:false,direction:'CREDIT',amountMinor:payout.amountMinor},
  ]}):await postResolvedJournal(tx,{idempotencyKey:'payout-reversal:'+payout.id,orgId:payout.orgId,refType:'PAYOUT_REVERSAL',refId:payout.id,memo:'Simulator payout reversal '+payout.id,createdBy:'system:payout',lines:original.entries.map(e=>{
   if(!['DEBIT','CREDIT'].includes(e.direction))throw new Error('Invalid payout ledger direction.')
   return {accountId:e.accountId,direction:e.direction==='DEBIT'?'CREDIT' as const:'DEBIT' as const,amountMinor:e.amountMinor}
  })})
  if(journal.replay)throw errors.conflict('Existing settlement journal requires reconciliation.')
  if(outcome==='FAILED')await tx.ledgerJournal.update({where:{id:original.id},data:{status:'REVERSED',reversedBy:journal.journalId}})
  await tx.payout.update({where:{id:payout.id},data:{status:outcome,reconciledAt:new Date(),failureReason:outcome==='FAILED'?reason.slice(0,300):null,...(outcome==='FAILED'?{reversalJournalId:journal.journalId}:{})}})
  await tx.settlementHold.updateMany({where:{orgId:payout.orgId,reason:heldReason(payout.id),releasedAt:null},data:{releasedAt:new Date(),releasedJournalId:journal.journalId}})
  return {changed:true}
 },{maxWait:10000,timeout:30000})
}
export const markPayoutPaid=(id:string)=>settlePayout(id,'PAID','')
export const failPayout=(id:string,reason:string)=>settlePayout(id,'FAILED',reason)
