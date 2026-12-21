import {randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {createOrder} from '../src/server/services/ordering'
import {applyProviderOutcome} from '../src/server/services/fulfilment'

if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Unexpected database.')
function check(v:unknown,label:string){if(!v)throw new Error(label);console.log('PASS '+label)}
async function main(){
 const marker='ci-paid-'+randomUUID()
 const buyer=await db.user.create({data:{email:marker+'@example.invalid',displayName:'Synthetic paid buyer',passwordHash:'synthetic'}})
 const org=await db.organization.create({data:{ownerId:buyer.id,name:'Synthetic receipt organizer',slug:marker,status:'ACTIVE'}})
 const event=await db.event.create({data:{orgId:org.id,slug:marker,title:'Synthetic receipt event',description:'Isolated test only',categorySlug:'music',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
 const tier=await db.ticketType.create({data:{orgId:org.id,eventId:event.id,name:'Paid',priceMinor:1000,quota:5,perBuyerLimit:10}})
 const reserve=async()=>{const r=await createOrder({eventId:event.id,userId:buyer.id,buyerName:buyer.displayName,buyerEmail:buyer.email!,items:[{ticketTypeId:tier.id,qty:1}]});return db.order.findUniqueOrThrow({where:{reference:r.orderReference}})}
 const makeAttempt=(orderId:string,n:number)=>db.paymentAttempt.create({data:{orderId,attemptNo:n,reference:'CI-'+randomUUID(),provider:'SIMULATOR',amountMinor:1000,status:'PENDING'}})
 const success=(id:string)=>applyProviderOutcome({attemptId:id,outcome:'SUCCESS',amountMinor:1000,source:'CALLBACK'})
 try{
  const order=await reserve(), a=await makeAttempt(order.id,1)
  const forged=await applyProviderOutcome({attemptId:a.id,outcome:'SUCCESS',amountMinor:999,source:'CALLBACK'})
  check(forged.outcome==='REJECTED','mismatched amount cannot issue ticket')
  const same=await Promise.all([success(a.id),success(a.id)])
  check(same.filter(x=>x.outcome==='FULFILLED').length===1,'concurrent identical success fulfils exactly once')
  check(await db.ticket.count({where:{orderId:order.id}})===1,'one ticket issued')
  const sale=await db.ledgerJournal.findUniqueOrThrow({where:{idempotencyKey:'order-payment:'+order.id+':'+a.id},include:{entries:true}})
  check(sale.entries.filter(e=>e.direction==='DEBIT').reduce((s,e)=>s+e.amountMinor,0)===1000&&sale.entries.filter(e=>e.direction==='CREDIT').reduce((s,e)=>s+e.amountMinor,0)===1000,'balanced receipt journal')
  await applyProviderOutcome({attemptId:a.id,outcome:'FAILURE',amountMinor:null,source:'CALLBACK'})
  check((await db.paymentAttempt.findUniqueOrThrow({where:{id:a.id}})).status==='SUCCESS','late failure cannot erase success')
  const excess=await makeAttempt(order.id,2)
  await Promise.all([success(excess.id),success(excess.id)])
  check(await db.ledgerJournal.count({where:{refId:order.id,refType:'ORDER_PAYMENT'}})===1&&await db.ticket.count({where:{orderId:order.id}})===1,'excess receipt never creates additional entitlement')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'order-receipt-review:'+order.id+':'+excess.id}})===1,'excess receipt held once')
  check((await db.order.findUniqueOrThrow({where:{id:order.id}})).status==='PAID','original paid entitlement preserved')
  const broken=await reserve(), b=await makeAttempt(broken.id,1)
  // Deliberate conflicting receipt number: force failure after inventory and ticket writes.
  const conflict=await db.invoice.create({data:{orgId:org.id,number:'RCPT-'+broken.reference,description:'Synthetic collision',amountMinor:1000,currency:'GHS',status:'PAID'}})
  const failed=await success(b.id).then(()=>false,()=>true)
  check(failed&&(await db.paymentAttempt.findUniqueOrThrow({where:{id:b.id}})).status==='PENDING'&&await db.ticket.count({where:{orderId:broken.id}})===0,'failed transaction preserves retryable payment and rolls back tickets')
  await db.invoice.delete({where:{id:conflict.id}})
  check((await success(b.id)).outcome==='FULFILLED','retry after failure completes transaction once')
  const late=await reserve(), c=await makeAttempt(late.id,1)
  // Model the expiry worker's completed release without touching unrelated orders.
  await db.$transaction([db.inventoryReservation.updateMany({where:{orderId:late.id},data:{status:'EXPIRED',expiresAt:new Date(Date.now()-1000)}}),db.ticketType.update({where:{id:tier.id},data:{reservedCount:{decrement:1},quota:2}}),db.order.update({where:{id:late.id},data:{status:'EXPIRED',expiresAt:new Date(Date.now()-1000)}})])
  check((await success(c.id)).outcome==='EXCEPTION_CAPACITY','late receipt with exhausted inventory enters review')
  check(await db.ticket.count({where:{orderId:late.id}})===0&&(await db.order.findUniqueOrThrow({where:{id:late.id}})).status==='EXCEPTION_REVIEW','no oversell or false paid entitlement')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'order-receipt-review:'+late.id+':'+c.id}})===1,'late receipt accounted as unallocated liability')
  console.log('PAID_TICKET_RECEIPT_SMOKE_PASS')
 }finally{await db.event.update({where:{id:event.id},data:{status:'DRAFT'}})}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Receipt smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
