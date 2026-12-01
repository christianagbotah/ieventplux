import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors, jsonList, pagination, sanitizeText } from '@/server/api'
import { db } from '@/lib/db'
import { eventOrgAccess } from '@/server/permissions'
import {broadcastMetadataSelect} from '@/server/broadcast-read-policy'
import {membershipsOf,orgCan} from '@/server/permissions'

/**
 * Broadcasts:
 *  GET  list (mine / live / replays)
 *  POST create (schedule) — organizer
 */
export async function GET(req: NextRequest) {
  return handle(async () => {
    const url = new URL(req.url)
    const { page, pageSize, offset } = pagination(req, 15, 50)
    const mine = url.searchParams.get('mine') === '1'

    if (mine) {
      const user = await requireUser()
      const orgId = url.searchParams.get('orgId') ?? undefined
      const memberships=await membershipsOf(user.id)
      const myOrgs=memberships.filter(m=>orgCan(m.role,'broadcast:manage')&&m.orgStatus==='ACTIVE').map(m=>m.orgId)
      if(orgId&&!myOrgs.includes(orgId))throw errors.forbidden('Broadcast management requires an accepted organizer role.')
      const items=await db.liveBroadcast.findMany({where:{event:{orgId:{in:orgId?[orgId]:myOrgs},deletedAt:null,org:{deletedAt:null,status:'ACTIVE'}}},select:broadcastMetadataSelect,orderBy:[{status:'asc'},{startedAt:'desc'},{id:'asc'}],take:40})
      return jsonOk({items},{headers:{'Cache-Control':'private, no-store'}})
    }

    const where = { status: 'LIVE', event: { visibility: 'PUBLIC', status:{in:['PUBLISHED','LIVE']}, deletedAt: null,org:{status:'ACTIVE',deletedAt:null} } }
    const items = await db.liveBroadcast.findMany({
      where,
      select:broadcastMetadataSelect,
      orderBy: { startedAt: 'desc' },
      skip: offset,
      take: pageSize,
    })
    const total = await db.liveBroadcast.count({ where })
    return jsonOk({items,total,page,pageSize,hasMore:page*pageSize<total},{headers:{'Cache-Control':'no-store'}})
  })
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser()
    const body = await readJson<Record<string, unknown>>(req)
    const eventId = String(body.eventId ?? '')
    const access = await eventOrgAccess(user.id, eventId, 'broadcast:manage')
    if (!access.event) throw errors.notFound('Event not found.')
    if (!access.allowed) throw errors.forbidden('Broadcast management requires an organizer role.')
    const title = sanitizeText(body.title, 140) || 'Live broadcast'
    const accessPolicy = ['FREE', 'PAID', 'TICKET_HOLDERS', 'INVITED'].includes(String(body.accessPolicy)) ? String(body.accessPolicy) : 'FREE'
    const priceMinor = accessPolicy === 'PAID' ? Math.max(100, Math.round(Number(body.priceMinor ?? 1000))) : null
    // Optional replay override (PAID passes only): when omitted, replay access
    // follows the same pass/ticket-benefit rules as the live room. 0 = free replay.
    const replayPriceMinor =
      accessPolicy === 'PAID' && body.replayPriceMinor !== undefined && body.replayPriceMinor !== null && body.replayPriceMinor !== ''
        ? Math.max(0, Math.round(Number(body.replayPriceMinor)))
        : null
    const broadcast = await db.liveBroadcast.create({
      select:broadcastMetadataSelect,
      data: {
        eventId,
        title,
        description: sanitizeText(body.description, 500) || null,
        accessPolicy,
        priceMinor,
        replayPriceMinor,
        status: 'SCHEDULED',
        viewerCapacity: Math.max(50, Math.min(20000, Number(body.viewerCapacity ?? 500))),
        createdById: user.id,
      },
    })
    return jsonOk({ broadcast, note: 'Schedule created. Open the Streaming Studio to manage it.' },{headers:{'Cache-Control':'private, no-store'}})
  })
}
