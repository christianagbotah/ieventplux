import {randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {createOrder} from '../src/server/services/ordering'
import {prepareOrderPayment,intakeCallback} from '../src/server/services/payments'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Unexpected database.')
function check(v:unknown,label:string){if(!v)throw new Error(label);console.log('PASS '+label)}
async function main(){
 const marker='ci-init-'+randomUUID()
 const user=await db.user.create({data:{email:marker+'@example.invalid',displayName:'Synthetic checkout user',passwordHash:'synthetic'}})
 const org=await db.organization.create({data:{ownerId:user.id,name:'Synthetic checkout organizer',slug:marker,status:'ACTIVE'}})
 const event=await db.event.create({data:{orgId:org.id,slug:marker,title:'Synthetic checkout event',description:'Isolated CI',categorySlug:'music',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
 const tier=await db.ticketType.create({data:{eventId:event.id,orgId:org.id,name:'Paid',priceMinor:1000,quota:10,perBuyerLimit:10}})
 try{
  const order=await createOrder({eventId:event.id,userId:user.id,buyerName:user.displayName,buyerEmail:user.email!,items:[{ticketTypeId:tier.id,qty:1}]})
  const reserve=()=>prepareOrderPayment(order.orderReference,user.id,'SIMULATOR')
  const outcomes=await Promise.allSettled([reserve(),reserve()])
  check(outcomes.filter(r=>r.status==='fulfilled').length===1,'only one provider initiation reservation')
  const won=outcomes.find(r=>r.status==='fulfilled')
  if(!won||won.status!=='fulfilled')throw new Error('No reserved attempt')
  const attempt=won.value.attempt
  await db.paymentAttempt.update({where:{id:attempt.id},data:{status:'UNKNOWN'}})
  check(await reserve().then(()=>false,()=>true),'uncertain initiation cannot create another attempt')
  await db.paymentAttempt.update({where:{id:attempt.id},data:{status:'FAILED'}})
  const retry=await reserve()
  check(retry.attempt.attemptNo===2,'explicit failed attempt allows next numbered attempt')
  await db.paymentAttempt.update({where:{id:retry.attempt.id},data:{status:'REDIRECTED',checkoutUrl:'/api/v1/payments/simulator/'+retry.attempt.reference}})
  check((await reserve()).attempt.id===retry.attempt.id,'active checkout URL is reused')
  check(await prepareOrderPayment(order.orderReference,'foreign-user','SIMULATOR').then(()=>false,()=>true),'foreign user cannot reserve an attempt')
  const callback={ResponseCode:'0000',TransactionId:marker,ClientReference:retry.attempt.reference,Amount:10}
  const cb=await Promise.all([intakeCallback(callback),intakeCallback(callback)])
  check(cb.filter(r=>r.result==='STORED').length===1&&cb.filter(r=>r.result==='DUPLICATE').length===1,'concurrent callbacks stored once')
  const stored=await db.providerEvent.findMany({where:{reference:retry.attempt.reference}})
  check(stored.length===1&&await db.outboxJob.count({where:{type:'PROCESS_PROVIDER_EVENT',payload:JSON.stringify({providerEventId:stored[0].id})}})===1,'one durable processing job accompanies callback')
  console.log('CHECKOUT_INITIATION_FENCE_SMOKE_PASS')
 }finally{await db.event.update({where:{id:event.id},data:{status:'DRAFT'}})}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Checkout smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
