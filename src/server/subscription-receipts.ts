import {db} from '../lib/db'
import {postJournalInTransaction} from './ledger'
import {confirmedAmountMatches} from './hubtel/security-policy'
import {isQaFixtureId} from './qa-fixture-policy'
import {notifyUser} from './services/notify'

type Input={attemptId:string;outcome:'SUCCESS'|'FAILURE'|'PENDING'|'UNKNOWN';amountMinor:number|null;providerPaymentId?:string|null;source:'CALLBACK'|'AUTHENTICATED_STATUS'|'RECONCILE'}
export async function applySubscriptionReceipt(input:Input):Promise<'ACTIVATED'|'FAILED'|'PENDING'|'REJECTED'>{
 const seed=await db.paymentAttempt.findUnique({where:{id:input.attemptId}})
 if(!seed?.invoiceId||seed.orderId||!['HUBTEL','SIMULATOR'].includes(seed.provider)||(seed.provider!=='SIMULATOR'&&input.source==='CALLBACK')||(seed.provider==='SIMULATOR'&&process.env.NODE_ENV==='production'))return 'REJECTED'
 const result=await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id"=${seed.invoiceId} FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "PaymentAttempt" WHERE "id"=${seed.id} FOR UPDATE`
  const attempt=await tx.paymentAttempt.findUniqueOrThrow({where:{id:seed.id}})
  const invoice=await tx.invoice.findUnique({where:{id:seed.invoiceId!},include:{org:true}})
  const done=(outcome:'ACTIVATED'|'FAILED'|'PENDING'|'REJECTED',notify=false)=>({outcome,notify,ownerId:invoice?.org.ownerId})
  if(!invoice||invoice.orderId||attempt.invoiceId!==invoice.id||attempt.orderId||isQaFixtureId(invoice.orgId)||attempt.status==='REVERSED')return done('REJECTED')
  if(input.outcome!=='SUCCESS'){
   if(input.outcome==='FAILURE'&&attempt.status!=='SUCCESS'){
    await tx.paymentAttempt.update({where:{id:attempt.id},data:{status:'FAILED',failureReason:'Authenticated provider failure.',lastStatusAt:new Date()}})
    return done('FAILED')
   }
   return done('PENDING')
  }
  if(!confirmedAmountMatches(input.amountMinor,attempt.amountMinor)||attempt.amountMinor!==invoice.amountMinor||attempt.amountMinor<=0||attempt.currency!=='GHS'||invoice.currency!==attempt.currency){
   if(attempt.status!=='SUCCESS')await tx.paymentAttempt.update({where:{id:attempt.id},data:{status:'UNKNOWN',failureReason:'Authenticated subscription amount/currency mismatch.'}})
   return done('REJECTED')
  }
  const saleKey='subscription-payment:'+attempt.id,reviewKey='subscription-receipt-review:'+attempt.id
  if(await tx.ledgerJournal.findUnique({where:{idempotencyKey:saleKey}}))return done('ACTIVATED')
  if(await tx.ledgerJournal.findUnique({where:{idempotencyKey:reviewKey}}))return done('REJECTED')
  const mark=async(reason:string|null)=>tx.paymentAttempt.update({where:{id:attempt.id},data:{status:'SUCCESS',verifiedAt:attempt.verifiedAt??new Date(),lastStatusAt:new Date(),failureReason:reason,providerPaymentId:input.providerPaymentId??attempt.providerPaymentId,rawResult:JSON.stringify({source:input.source})}})
  if(attempt.status==='SUCCESS'&&invoice.status==='PAID'){
   await mark('REVIEW: legacy subscription receipt lacks an exact journal.')
   return done('REJECTED')
  }
  const review=async(reason:string)=>{
   await postJournalInTransaction(tx,{idempotencyKey:reviewKey,orgId:invoice.orgId,refType:'ADJUSTMENT',refId:invoice.id,memo:'Unallocated subscription receipt '+invoice.number,createdBy:'system:subscription',lines:[
    {accountCode:'collections',orgScoped:false,direction:'DEBIT',amountMinor:attempt.amountMinor},
    {accountCode:'unallocated_receipts',orgScoped:false,direction:'CREDIT',amountMinor:attempt.amountMinor},
   ]})
   await mark('REVIEW: '+reason)
   return done('REJECTED')
  }
  if(invoice.status!=='DUE'||!invoice.purchasePlanId||!invoice.purchasePeriodDays||!Number.isSafeInteger(invoice.purchasePeriodDays)||invoice.purchasePeriodDays<1||invoice.purchasePeriodDays>366)return review('Subscription invoice has no usable immutable plan binding or is already paid.')
  await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${invoice.orgId} FOR UPDATE`
  const org=await tx.organization.findUniqueOrThrow({where:{id:invoice.orgId}})
  const plan=await tx.subscriptionPlan.findUnique({where:{id:invoice.purchasePlanId}})
  if(org.deletedAt||org.status!=='ACTIVE'||!plan||!plan.active||plan.currency!==invoice.currency)return review('Purchased plan or organization is unavailable.')
  const existing=await tx.subscription.findUnique({where:{orgId:invoice.orgId}})
  const now=new Date()
  // Same-plan renewal preserves remaining paid time. Plan switches start the
  // purchased period now; no invented proration or automatic renewal.
  const start=existing?.planId===plan.id&&existing.status==='ACTIVE'&&existing.currentPeriodEnd>now?existing.currentPeriodEnd:now
  const end=new Date(start.getTime()+invoice.purchasePeriodDays*86400000)
  const subscription=await tx.subscription.upsert({where:{orgId:invoice.orgId},create:{orgId:invoice.orgId,planId:plan.id,status:'ACTIVE',currentPeriodEnd:end},update:{planId:plan.id,status:'ACTIVE',currentPeriodEnd:end,cancelledAt:null}})
  await postJournalInTransaction(tx,{idempotencyKey:saleKey,orgId:invoice.orgId,refType:'SUBSCRIPTION',refId:invoice.id,memo:'Subscription payment '+invoice.number,createdBy:'system:subscription',lines:[
   {accountCode:'collections',orgScoped:false,direction:'DEBIT',amountMinor:attempt.amountMinor},
   {accountCode:'subscriptions_revenue',orgScoped:false,direction:'CREDIT',amountMinor:attempt.amountMinor},
  ]})
  await tx.invoice.update({where:{id:invoice.id},data:{subscriptionId:subscription.id,status:'PAID',paidAt:now}})
  await mark(null)
  return done('ACTIVATED',true)
 },{maxWait:10000,timeout:30000})
 if(result.notify&&result.ownerId)await notifyUser({userId:result.ownerId,type:'SUBSCRIPTION',title:'Subscription active',body:'Your purchased plan is now active.',link:'#/organizer?tab=billing'}).catch(()=>{})
 return result.outcome
}
