import {randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {createOrder} from '../src/server/services/ordering'
import {applyProviderOutcome} from '../src/server/services/fulfilment'
import {requestRefund,approveRefund,processRefund,rejectRefund} from '../src/server/services/refunds'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Unexpected database.')
function check(v:unknown,label:string){if(!v)throw new Error(label);console.log('PASS '+label)}
async function main(){
 const marker='ci-refund-'+randomUUID()
 const user=await db.user.create({data:{email:marker+'@example.invalid',displayName:'Synthetic refund buyer',passwordHash:'synthetic'}})
 const org=await db.organization.create({data:{ownerId:user.id,name:'Synthetic refund organizer',slug:marker,status:'ACTIVE'}})
 const event=await db.event.create({data:{orgId:org.id,slug:marker,title:'Synthetic refund event',description:'Isolated CI',categorySlug:'music',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
 const tier=await db.ticketType.create({data:{orgId:org.id,eventId:event.id,name:'Paid',priceMinor:1000,quota:10,perBuyerLimit:10}})
 const paid=async()=>{
  const r=await createOrder({eventId:event.id,userId:user.id,buyerName:user.displayName,buyerEmail:user.email!,items:[{ticketTypeId:tier.id,qty:1}]})
  const order=await db.order.findUniqueOrThrow({where:{reference:r.orderReference}})
  const attempt=await db.paymentAttempt.create({data:{orderId:order.id,reference:'CI-'+randomUUID(),provider:'SIMULATOR',amountMinor:1000,status:'PENDING'}})
  check((await applyProviderOutcome({attemptId:attempt.id,outcome:'SUCCESS',amountMinor:1000,source:'CALLBACK'})).outcome==='FULFILLED','synthetic receipt fulfilled')
  return {order,attempt}
 }
 const request=(id:string)=>requestRefund({orderId:id,requestedBy:user.id,scope:{kind:'buyer',userId:user.id},reason:'Synthetic refund request'})
 try{
  const {order,attempt}=await paid()
  const cases=await Promise.allSettled([request(order.id),request(order.id)])
  check(cases.filter(c=>c.status==='fulfilled').length===1,'one concurrent refund request')
  const won=cases.find(c=>c.status==='fulfilled')
  if(!won||won.status!=='fulfilled')throw new Error('No refund case')
  const rc=won.value
  check(await processRefund(rc.id,user.id).then(()=>false,()=>true),'unapproved refund cannot process')
  await approveRefund(rc.id,user.id)
  const results=await Promise.all([processRefund(rc.id,user.id),processRefund(rc.id,user.id)])
  check(results.every(r=>r.status==='PROCESSED')&&results[0].journalId===results[1].journalId,'duplicate simulator processing has one outcome')
  check(await db.ticket.count({where:{orderId:order.id,status:'REFUNDED'}})===1,'one refunded entitlement')
  check((await db.ticketType.findUniqueOrThrow({where:{id:tier.id}})).soldCount===0,'stock released once')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'refund:'+rc.id}})===1,'one reversal')
  check((await db.ledgerJournal.findUniqueOrThrow({where:{idempotencyKey:'order-payment:'+order.id+':'+attempt.id}})).reversedBy===results[0].journalId,'exact original journal linked')
  check(await rejectRefund(rc.id,user.id,'Cannot reject processed refund').then(()=>false,()=>true),'terminal case cannot be rejected')
  const next=await paid()
  const pending=await request(next.order.id)
  await approveRefund(pending.id,user.id)
  // Simulated check-in occurring before processing requires manual review.
  await db.ticket.updateMany({where:{orderId:next.order.id},data:{status:'CHECKED_IN'}})
  check(await processRefund(pending.id,user.id).then(()=>false,()=>true),'changed ticket status blocks refund')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'refund:'+pending.id}})===0,'blocked refund posts no reversal')
  console.log('REFUND_TRANSACTION_SMOKE_PASS')
 }finally{await db.event.update({where:{id:event.id},data:{status:'DRAFT'}})}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Refund smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
