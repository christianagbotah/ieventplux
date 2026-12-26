/** Synthetic HTTP acceptance for sold ticket entitlements. No provider calls. */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { db } from '../src/lib/db'

if (process.env.CI !== 'true' || process.env.IEVENTPLUX_ISOLATED_DB_TEST !== 'yes' || process.env.NODE_ENV === 'production') {
  throw new Error('Disposable CI only.')
}
const dbUrl = new URL(process.env.DATABASE_URL ?? '')
const base = new URL(process.env.TICKET_TIER_SMOKE_URL ?? 'http://127.0.0.1:3000')
if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || base.pathname !== '/'
  || base.username || base.password || base.search || base.hash
  || !['127.0.0.1', 'localhost'].includes(dbUrl.hostname)
  || !(dbUrl.port === '5432' && dbUrl.pathname === '/ieventplux'
    || /^\/evt_ticket_tier_ci_[0-9]+$/.test(dbUrl.pathname))) {
  throw new Error('Unexpected synthetic server or database.')
}

function check(value: unknown, label: string) {
  if (!value) throw new Error(label)
  console.log('PASS ' + label)
}

async function actor(name: string) {
  const user = await db.user.create({ data: { email: randomUUID() + '@example.invalid', displayName: name, passwordHash: 'synthetic-no-login' } })
  const token = randomBytes(32).toString('hex')
  await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 600000) } })
  return { ...user, cookie: 'ievx_session=' + token }
}

async function main() {
  const ref = 'ci-ticket-tier-' + randomUUID()
  const [owner, manager, buyer] = await Promise.all([actor('Fixture owner'), actor('Fixture event manager'), actor('Fixture buyer')])
  const org = await db.organization.create({ data: { ownerId: owner.id, slug: ref, name: 'Fixture ticket organizer', status: 'ACTIVE' } })
  await db.membership.createMany({ data: [
    { orgId: org.id, userId: owner.id, role: 'OWNER', acceptedAt: new Date() },
    { orgId: org.id, userId: manager.id, role: 'EVENT_MANAGER', acceptedAt: new Date() },
  ] })
  const event = await db.event.create({ data: {
    orgId: org.id, slug: ref, title: 'Fixture hybrid event', description: 'Synthetic isolated acceptance',
    categorySlug: 'community', status: 'PUBLISHED',
    startsAt: new Date(Date.now() + 3600000), endsAt: new Date(Date.now() + 7200000),
  } })
  const createTier = (name: string) => db.ticketType.create({ data: {
    orgId: org.id, eventId: event.id, name, kind: 'PHYSICAL', includesVirtualAccess: false, quota: 5, priceMinor: 100,
  } })
  const tier = await createTier('Fixture ticket tier')
  const path = (tierId: string) => `/events/${event.id}/ticket-types/${tierId}`
  const call = (path: string, method: string, cookie: string, body: object) => fetch(new URL('/api/v1' + path, base), {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error',
  })
  const edit = (cookie: string, tierId: string, body: object) => call(path(tierId), 'PATCH', cookie, body)
  check((await edit(buyer.cookie, tier.id, { includesVirtualAccess: true })).status === 403, 'buyer cannot edit organizer ticket tiers')
  check((await edit(manager.cookie, tier.id, { includesVirtualAccess: true })).status === 200, 'event manager can configure online access before first order')
  const order = await db.order.create({ data: {
    orgId: org.id, eventId: event.id, userId: buyer.id, buyerName: buyer.displayName, buyerEmail: buyer.email!,
    reference: ref, kind: 'PAID', status: 'EXPIRED', totalMinor: 100, subtotalMinor: 100,
  } })
  const item = await db.orderItem.create({ data: { orderId: order.id, ticketTypeId: tier.id, qty: 1, unitPriceMinor: 100, lineTotalMinor: 100 } })
  const toggle = await edit(owner.cookie, tier.id, { includesVirtualAccess: false, name: 'Must not partially apply' })
  check(toggle.status === 409, 'any order history blocks changes to promised online access')
  check((await edit(owner.cookie, tier.id, { priceMinor: 150 })).status === 409, 'any order history still blocks repricing')
  const kept = await db.ticketType.findUniqueOrThrow({ where: { id: tier.id } })
  check(kept.includesVirtualAccess && kept.name === tier.name && kept.priceMinor === 100, 'rejected changes leave the entire tier intact')
  check((await edit(owner.cookie, tier.id, { includesVirtualAccess: true, name: 'Clarified ticket tier' })).status === 200, 'saving unchanged access still permits ordinary name updates')
  const issuedTier = await createTier('Fixture issue without order')
  const ticket = await db.ticket.create({ data: {
    eventId: event.id, ticketTypeId: issuedTier.id, userId: buyer.id, holderName: buyer.displayName,
    code: 'TKT-CI-' + randomUUID(), qrSecret: 'synthetic-issue-fixture',
  } })
  check((await edit(owner.cookie, issuedTier.id, { includesVirtualAccess: true })).status === 409, 'issued ticket alone blocks retroactive access grant')
  check((await edit(owner.cookie, issuedTier.id, { priceMinor: 150 })).status === 409, 'issued ticket alone blocks retroactive repricing')
  const transition = '/events/' + event.id + '/transition'
  check((await call(transition, 'POST', manager.cookie, { to: 'CANCELLED' })).status === 403, 'event manager cannot cancel the event')
  check((await call(transition, 'POST', owner.cookie, { to: 'CANCELLED', reason: 'Synthetic cancellation' })).status === 200, 'owner can cancel the event')
  const savedItem = await db.orderItem.findUniqueOrThrow({ where: { id: item.id } })
  const savedOrder = await db.order.findUniqueOrThrow({ where: { id: order.id } })
  const savedTicket = await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })
  check(savedItem.unitPriceMinor === 100 && savedOrder.status === 'EXPIRED' && savedTicket.status === 'VALID', 'changes and cancellation leave recorded price, order and issued credential history intact')
  console.log('TICKET_TIER_ENTITLEMENT_SMOKE_PASS')
}
main().catch((e) => { console.error(e instanceof Error ? e.message : 'Synthetic ticket smoke failed'); process.exitCode = 1 })
  .finally(() => db.$disconnect())
