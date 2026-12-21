import { randomUUID } from 'node:crypto'
import { db } from '../src/lib/db'
import { createOrder } from '../src/server/services/ordering'
import { ApiError } from '../src/server/api'

if (process.env.CI !== 'true' || process.env.IEVENTPLUX_ISOLATED_DB_TEST !== 'yes' || process.env.NODE_ENV === 'production') throw new Error('Isolated CI only.')
const url = new URL(process.env.DATABASE_URL ?? '')
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.port !== '5432' || url.pathname !== '/ieventplux') throw new Error('Unexpected database.')
function check(value: unknown, label: string) { if (!value) throw new Error(label); console.log('PASS '+label) }
async function main() {
  const org = await db.organization.findUniqueOrThrow({where:{slug:'lightworld-chapel'}})
  const marker = 'ci-promotion-'+randomUUID()
  const users = await Promise.all([1,2].map(i=>db.user.create({data:{email:marker+'-'+i+'@example.invalid',displayName:'Synthetic buyer',passwordHash:'synthetic'}})))
  const event = await db.event.create({data:{orgId:org.id,slug:marker,title:'Synthetic discount concurrency',description:'Isolated checkout test only',categorySlug:'music',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
  // This disposable database test only reserves stock. It never initiates payment.
  const tiers = await Promise.all([1,2].map(i=>db.ticketType.create({data:{eventId:event.id,orgId:org.id,name:'Tier '+i,priceMinor:1000,quota:5}})))
  await db.discountCode.create({data:{eventId:event.id,code:'ONE',pctOff:10,maxUses:1}})
  const checkout = (i:number)=>createOrder({eventId:event.id,userId:users[i].id,buyerName:'Synthetic buyer',buyerEmail:users[i].email!,discountCode:'ONE',items:[{ticketTypeId:tiers[i].id,qty:1}]})
  const outcomes=await Promise.allSettled([checkout(0),checkout(1)])
  check(outcomes.filter(r=>r.status==='fulfilled').length===1,'exactly one concurrent buyer obtains the final promotion hold')
  check(outcomes.some(r=>r.status==='rejected'&&r.reason instanceof ApiError&&r.reason.status===409),'losing buyer receives conflict')
  const orders=await db.order.findMany({where:{eventId:event.id}})
  check(orders.length===1&&orders[0].totalMinor===900,'one immutable checkout snapshot created')
  check((await db.ticketType.findMany({where:{eventId:event.id}})).reduce((n,t)=>n+t.reservedCount,0)===1,'failed transaction releases its tentative inventory claim')
  // Mark the synthetic hold expired, then ensure a different tier can reserve.
  await db.order.update({where:{id:orders[0].id},data:{expiresAt:new Date(Date.now()-1000)}})
  const loser=outcomes[0].status==='rejected'?0:1
  const next=await checkout(loser)
  check(next.totalMinor===900,'expired checkout stops holding the promotion')
  console.log('CHECKOUT_PROMOTION_SMOKE_PASS')
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Checkout promotion smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
