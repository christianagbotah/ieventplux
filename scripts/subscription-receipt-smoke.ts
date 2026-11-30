import {randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {applySubscriptionReceipt} from '../src/server/subscription-receipts'
import {activateSubscription} from '../src/server/services/subscriptions'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Unexpected database.')
function check(v:unknown,label:string){if(!v)throw new Error(label);console.log('PASS '+label)}
async function main(){
 const marker='ci-sub-'+randomUUID()
 const user=await db.user.create({data:{email:marker+'@example.invalid',displayName:'Synthetic subscription buyer',passwordHash:'synthetic'}})
 const org=await db.organization.create({data:{ownerId:user.id,name:'Synthetic subscription organizer',slug:marker,status:'ACTIVE'}})
 const plan=await db.subscriptionPlan.create({data:{code:marker,name:'Synthetic test plan',priceMinor:1000,billingPeriodDays:30}})
 const make=async(bound:boolean)=>{
  const invoice=await db.invoice.create({data:{orgId:org.id,number:'CI-'+randomUUID(),description:'Synthetic subscription invoice',amountMinor:1000,status:'DUE',...(bound?{purchasePlanId:plan.id,purchasePeriodDays:30}:{})}})
  const attempt=await db.paymentAttempt.create({data:{invoiceId:invoice.id,reference:'CI-'+randomUUID(),provider:'SIMULATOR',amountMinor:1000,status:'PENDING'}})
  return {invoice,attempt}
 }
 const success=(id:string)=>applySubscriptionReceipt({attemptId:id,outcome:'SUCCESS',amountMinor:1000,source:'CALLBACK'})
 try{
  check(await activateSubscription(org.id,plan.id).then(()=>false,()=>true),'paid plan cannot activate without bound verified receipt')
  const {invoice,attempt}=await make(true)
  await db.subscriptionPlan.update({where:{id:plan.id},data:{priceMinor:2000,billingPeriodDays:90}})
  const results=await Promise.all([success(attempt.id),success(attempt.id)])
  check(results.every(r=>r==='ACTIVATED'),'same verified receipt replay is idempotent')
  const sub=await db.subscription.findUniqueOrThrow({where:{orgId:org.id}})
  const days=(sub.currentPeriodEnd.getTime()-Date.now())/86400000
  check(sub.planId===plan.id&&days>29.9&&days<=30,'activation uses invoice snapshot, not changed plan price or period')
  check(await db.invoice.count({where:{orgId:org.id}})===1,'no duplicate paid invoice')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'subscription-payment:'+attempt.id}})===1,'single subscription revenue journal')
  check((await db.invoice.findUniqueOrThrow({where:{id:invoice.id}})).subscriptionId===sub.id,'invoice linked to activated subscription')
  const renewal=await make(true)
  check(await success(renewal.attempt.id)==='ACTIVATED','same plan renewal accepted')
  const renewed=await db.subscription.findUniqueOrThrow({where:{orgId:org.id}})
  check(renewed.currentPeriodEnd.getTime()-sub.currentPeriodEnd.getTime()===30*86400000,'renewal preserves remaining paid term')
  const legacy=await make(false)
  check(await success(legacy.attempt.id)==='REJECTED','legacy receipt without plan binding enters review')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'subscription-receipt-review:'+legacy.attempt.id}})===1,'legacy received money held without subscription revenue')
  check((await db.invoice.findUniqueOrThrow({where:{id:legacy.invoice.id}})).status==='DUE','legacy invoice not falsely paid')
  check((await db.subscription.findUniqueOrThrow({where:{orgId:org.id}})).currentPeriodEnd.getTime()===renewed.currentPeriodEnd.getTime(),'unbound receipt cannot change entitlement')
  console.log('SUBSCRIPTION_RECEIPT_SMOKE_PASS')
 }finally{await db.subscriptionPlan.update({where:{id:plan.id},data:{active:false}})}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Subscription receipt smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
