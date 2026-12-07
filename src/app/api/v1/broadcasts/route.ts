import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors, jsonList, pagination, sanitizeText } from '@/server/api'
import { db } from '@/lib/db'
import {canScheduleBroadcast,validCapacity,validPassPrice} from '@/server/broadcast-studio-policy'
import { eventOrgAccess } from '@/server/permissions'
import {studioStopProjection} from '@/server/stream-stop-policy'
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
      const expectedUserId=url.searchParams.get('expectedUserId')
      if(expectedUserId!==null&&expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the studio.')
      const orgId = url.searchParams.get('orgId') ?? undefined
      const memberships=await membershipsOf(user.id)
      const myOrgs=memberships.filter(m=>orgCan(m.role,'broadcast:manage')&&m.orgStatus==='ACTIVE').map(m=>m.orgId)
      if(orgId&&!myOrgs.includes(orgId))throw errors.forbidden('Broadcast management requires an accepted organizer role.')
      const studioPage=pagination(req,40,50)
      if(!Number.isSafeInteger(studioPage.page)||!Number.isSafeInteger(studioPage.pageSize)||studioPage.offset>50000)throw errors.badRequest('Invalid broadcast page.')
      const studioWhere={event:{orgId:{in:orgId?[orgId]:myOrgs},deletedAt:null,org:{deletedAt:null,status:'ACTIVE'}}}
      const items=await db.liveBroadcast.findMany({where:studioWhere,select:{...broadcastMetadataSelect,providerClaim:{select:{state:true,stopRequestedAt:true,inputId:true}},event:{select:{...broadcastMetadataSelect.event.select,org:{select:{...broadcastMetadataSelect.event.select.org.select,ownerId:true}}}}},orderBy:[{status:'asc'},{startedAt:'desc'},{id:'asc'}],skip:studioPage.offset,take:studioPage.pageSize+1})
      const hasMore=items.length>studioPage.pageSize
      const safeItems=items.slice(0,studioPage.pageSize).map(({providerClaim,event:{org:{ownerId,...org},...event},...item})=>({...item,event:{...event,org},...studioStopProjection(providerClaim,ownerId===user.id)}))
      return jsonOk({items:safeItems,page:studioPage.page,pageSize:studioPage.pageSize,hasMore},{headers:{'Cache-Control':'private, no-store'}})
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
    if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the studio.')
    const eventId = String(body.eventId ?? '')
    const access = await eventOrgAccess(user.id, eventId, 'broadcast:manage')
    if (!access.event) throw errors.notFound('Event not found.')
    if (!access.allowed) throw errors.forbidden('Broadcast management requires an organizer role.')
    if(access.membership?.orgStatus!=='ACTIVE'||!canScheduleBroadcast(access.event.status))throw errors.conflict('Select an active event that can be scheduled.')
    const title=sanitizeText(body.title,140)
    if(!title)throw errors.badRequest('Broadcast title is required.')
    const accessPolicy=body.accessPolicy??'FREE'
    if(typeof accessPolicy!=='string'||!['FREE','PAID','TICKET_HOLDERS','INVITED'].includes(accessPolicy))throw errors.badRequest('Select a valid access policy.')
    const priceMinor=accessPolicy==='PAID'?body.priceMinor:null
    const replayPriceMinor=accessPolicy==='PAID'?(body.replayPriceMinor??null):null
    if(accessPolicy==='PAID'&&(!validPassPrice(priceMinor)||(replayPriceMinor!==null&&!validPassPrice(replayPriceMinor))))throw errors.badRequest('Paid pass and optional replay price must be at least ₵1.00, as whole minor units.')
    const viewerCapacity=body.viewerCapacity??500
    if(!validCapacity(viewerCapacity))throw errors.badRequest('Viewer capacity must be a whole number between 50 and 20,000.')
    const broadcast = await db.liveBroadcast.create({
      select:broadcastMetadataSelect,
      data: {
        eventId,
        title,
        description: sanitizeText(body.description, 500) || null,
        accessPolicy,
        priceMinor:priceMinor as number|null,
        replayPriceMinor:replayPriceMinor as number|null,
        status: 'SCHEDULED',
        viewerCapacity:viewerCapacity as number,
        createdById: user.id,
      },
    })
    return jsonOk({ broadcast, note: 'Schedule created. Open the Streaming Studio to manage it.' },{headers:{'Cache-Control':'private, no-store'}})
  })
}
