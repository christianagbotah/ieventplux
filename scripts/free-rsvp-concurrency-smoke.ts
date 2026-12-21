import { randomUUID } from 'node:crypto'
import { db } from '../src/lib/db'
import { createOrder, releaseExpiredReservations } from '../src/server/services/ordering'
import { fulfilFreeOrder } from '../src/server/services/fulfilment'
import { ApiError } from '../src/server/api'
if (process.env.CI !== 'true' || process.env.IEVENTPLUX_ISOLATED_DB_TEST !== 'yes' || process.env.NODE_ENV === 'production') throw new Error('Isolated CI only.')
const url = new URL(process.env.DATABASE_URL ?? '')
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.port !== '5432' || url.pathname !== '/ieventplux') throw new Error('Unexpected database.')
function check(value: unknown, label: string) { if (!value) throw new Error(label); console.log('PASS '+label) }
async function main() {
  const marker = 'ci-free-rsvp-'+randomUUID()
  const buyer = await db.user.create({data:{email:marker+'@example.invalid',displayName:'Synthetic RSVP buyer',passwordHash:'synthetic'}})
  const org = await db.organization.create({data:{ownerId:buyer.id,name:'Synthetic RSVP organizer',slug:marker,status:'ACTIVE'}})
  const event = await db.event.create({data:{orgId:org.id,slug:marker,title:'Synthetic free RSVP',description:'Isolated test only',categorySlug:'music',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
  const tier = await db.ticketType.create({data:{eventId:event.id,orgId:org.id,name:'Free',priceMinor:0,quota:10,perBuyerLimit:10}})
  const reserve = async () => {
    const result = await createOrder({eventId:event.id,userId:buyer.id,buyerName:buyer.displayName,buyerEmail:buyer.email!,items:[{ticketTypeId:tier.id,qty:1}]})
    return db.order.findUniqueOrThrow({where:{reference:result.orderReference}})
  }
  try {
    const order = await reserve()
    const results = await Promise.all([fulfilFreeOrder(order.id),fulfilFreeOrder(order.id)])
    check(results.reduce((n,r)=>n+r.tickets,0)===1,'concurrent confirmation issues exactly one ticket')
    check(await db.ticket.count({where:{orderId:order.id}})===1,'one durable ticket for one reservation')
    const after=await db.ticketType.findUniqueOrThrow({where:{id:tier.id}})
    check(after.soldCount===1&&after.reservedCount===0,'stock consumed once')
    const expired=await reserve()
    const past=new Date(Date.now()-5000)
    await db.order.update({where:{id:expired.id},data:{expiresAt:past}})
    await db.inventoryReservation.updateMany({where:{orderId:expired.id},data:{expiresAt:past}})
    const race=await Promise.allSettled([fulfilFreeOrder(expired.id),releaseExpiredReservations(),releaseExpiredReservations()])
    check(race[0].status==='rejected'&&race[0].reason instanceof ApiError&&race[0].reason.status===409,'expired free order requires new checkout')
    check(race.slice(1).every(r=>r.status==='fulfilled'),'concurrent expiry sweeps complete')
    const finalStock=await db.ticketType.findUniqueOrThrow({where:{id:tier.id}})
    check(finalStock.reservedCount===0&&finalStock.soldCount===1,'expiry cannot decrement stock twice')
    const revoked=await reserve()
    await db.event.update({where:{id:event.id},data:{visibility:'INVITE_ONLY'}})
    const denied=await fulfilFreeOrder(revoked.id).then(()=>false,e=>e instanceof ApiError&&e.status===403)
    check(denied&&await db.ticket.count({where:{orderId:revoked.id}})===0,'confirmation rechecks private invitation')
    console.log('FREE_RSVP_CONCURRENCY_SMOKE_PASS')
  } finally {
    await db.event.update({where:{id:event.id},data:{status:'DRAFT'}})
  }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Free RSVP smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
