import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors, rateLimit, jsonList, pagination } from '@/server/api'
import { db } from '@/lib/db'
import { eventOrgAccess } from '@/server/permissions'
import { issuePlayback, verifyPlayback, startBroadcast, endBroadcast, rotateStreamKey, resolveEntitlement, moderateChatMessage } from '@/server/services/broadcasts'
import {changeBroadcastInvitation,listBroadcastInvitations} from '@/server/services/broadcast-invitations'
import {requestOwnedStreamStop,StreamStopRequestError} from '@/server/services/stream-stop'
import { realtimeEmit } from '@/server/services/realtime'
import { env } from '@/server/env'
import {requireReadableBroadcast,currentViewerAccess} from '@/server/broadcast-read-access'
import {broadcastMetadataSelect,liveOrReplay} from '@/server/broadcast-read-policy'

type RouteContext = { params: Promise<{ id: string; action: string }> }

/** Organizer gate for studio operations (start/end/rotate/chat moderation). */
async function requireBroadcastManage(broadcastId: string, userId: string) {
  const broadcast = await db.liveBroadcast.findUnique({ where: { id: broadcastId }, select: { id: true, eventId: true, status: true } })
  if (!broadcast) throw errors.notFound('Broadcast not found.')
  const access = await eventOrgAccess(userId, broadcast.eventId, 'broadcast:manage')
  if (!access.allowed) throw errors.forbidden('Broadcast control is organizer-only.')
  return broadcast
}

/**
 * Broadcast sub-actions:
 *  GET  chat           → chat history (viewers: VISIBLE only · organizers: all statuses)
 *  POST chat           → send chat message (rate-limited)
 *  POST play           → entitlement check + short-lived playback token (10 min; replay or live)
 *  POST heartbeat      → keep playback session alive
 *  POST chat-moderate  → organizer hide/flag/restore a chat message
 *  POST start / end / rotate-key → organizer studio operations (org-gated)
 *  POST invitation → grant/revoke invitation-only viewer access
 *  POST request-stop → current owner persists private provider-stop intent
 */
export async function GET(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { id, action } = await ctx.params

    if (action === 'invitation') {
      const user=await requireUser()
      if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Your account changed. Refresh the studio.')
      await rateLimit(req,'broadcast-invitation-roster',60,60_000)
      const raw=req.nextUrl.searchParams.get('page')??'1'
      if(!/^\d{1,5}$/.test(raw))throw errors.badRequest('Invalid invitation page.')
      const result=await listBroadcastInvitations({broadcastId:id,actorId:user.id,page:Number(raw)})
      return jsonOk(result,{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'chat') {
      const { page, pageSize, offset } = pagination(req, 40, 100)
      // Viewers read VISIBLE only. Organizers (broadcast:manage) see the full
      // moderation ledger — HIDDEN and FLAGGED rows included, with status labels.
      const user=await requireUser()
      const {row,manager:organizer}=await requireReadableBroadcast(id,user.id)
      if(!organizer&&(!liveOrReplay(row.status,row.recordingStatus)||!await currentViewerAccess(row,user.id)))throw errors.forbidden('Viewing access is required for chat.')
      const statusFilter = organizer ? undefined : 'VISIBLE'
      const messages = await db.chatMessage.findMany({
        where: { broadcastId: id, ...(statusFilter ? { status: statusFilter } : {}) },
        select: { id:true,body:true,status:true,createdAt:true,user:{select:{id:true,displayName:true,avatarUrl:true}} },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: pageSize,
      })
      const total = await db.chatMessage.count({ where: { broadcastId: id, ...(statusFilter ? { status: statusFilter } : {}) } })
      return jsonOk({items:messages.reverse(),total,page,pageSize,hasMore:page*pageSize<total},{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'detail') {
      const session=await (await import('@/server/auth')).getSession()
      const {row}=await requireReadableBroadcast(id,session?.user.id)
      const broadcast=await db.liveBroadcast.findUnique({where:{id},select:broadcastMetadataSelect})
      if(!broadcast)throw errors.notFound('Broadcast not found.')
      const allowed=Boolean(session&&await currentViewerAccess(row,session.user.id))
      const access={allowed,...(!allowed?{reason:session?'expired_or_revoked':'sign_in_required',requires:broadcast.accessPolicy}:{})}
      // Replay surface: an ENDED broadcast with a ready recording plays back on
      // demand (same access policy as live; capacity does not apply to replays).
      // replayPriceMinor overrides the pass price for on-demand viewing; when
      // unset the live-pass price/ticket-benefit rules carry over.
      const isReplay = broadcast.status === 'ENDED'
      const replayEffectiveMinor = broadcast.replayPriceMinor ?? broadcast.priceMinor
      const replay = {
        available: isReplay && broadcast.recordingStatus === 'AVAILABLE',
        effectivePriceMinor: isReplay ? replayEffectiveMinor : null,
      }
      // Ingest credentials are NEVER shown here: the raw stream key is only
      // revealed once, by the explicit start/rotate-key organizer actions.
      // (Detail previously auto-rotated on every organizer page load while LIVE —
      // killing a running OBS uplink mid-stream. Fixed this round.)
      const providerBound=Boolean(await db.streamProviderClaim.findUnique({where:{broadcastId:id},select:{broadcastId:true}}))
      const synthetic=env.videoProvider==='simulator'&&!providerBound
      return jsonOk({
        broadcast,
        access,
        ingest: null,
        replay,
        delivery: synthetic ? 'SYNTHETIC' : 'CLOUDFLARE_STREAM',
        deliveryNote:
          synthetic
            ? 'Synthetic stream — Cloudflare Stream credentials are not configured. Entitlement, tokens and session enforcement are fully active.'
            : 'Real streaming is unavailable pending lifecycle and provider certification.',
      },{headers:{'Cache-Control':'private, no-store'}})
    }

    throw errors.notFound('Unknown broadcast endpoint.')
  })
}

export async function POST(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { id, action } = await ctx.params
    const user = await requireUser()
    const body = await readJson<Record<string, unknown>>(req).catch(() => ({}) as Record<string, unknown>)
    if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the studio.')

    if (action === 'play') {
      await rateLimit(req, 'playback', 30, 60_000)
      const result = await issuePlayback({ broadcastId: id, userId: user.id, ip: req.headers.get('x-forwarded-for') ?? undefined })
      return jsonOk(result,{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'verify') {
      const token = String(body.token ?? '')
      const result = await verifyPlayback(id, token,user.id)
      if (!result.ok) throw errors.forbidden(`Playback session ${result.reason.toLowerCase()}.`)
      return jsonOk({ valid: true },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'heartbeat') {
      const token = String(body.token ?? '')
      const result = await verifyPlayback(id, token,user.id)
      if (!result.ok) throw errors.forbidden(`Playback session ${result.reason.toLowerCase()}.`)
      const session = await db.playbackSession.findUnique({ where: { id: result.session?.id ?? '' } })
      return jsonOk({ alive: true, expiresAt: session?.expiresAt },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'chat') {
      await rateLimit(req, 'chat', 15, 60_000)
      const text = (await import('@/server/api')).sanitizeText(body.body, 400)
      if (text.length < 1) throw errors.badRequest('Message is empty.')
      const {row:broadcast}=await requireReadableBroadcast(id,user.id)
      if(!await currentViewerAccess(broadcast,user.id))throw errors.forbidden('Viewing access is required for chat.')
      if (broadcast.status !== 'LIVE') throw errors.conflict('Chat is only available during live broadcasts.')
      const message = await db.chatMessage.create({
        data: { broadcastId: id, userId: user.id, orgId: (await db.event.findUnique({ where: { id: broadcast.eventId }, select: { orgId: true } }))?.orgId ?? null, body: text },
      })
      const relayed = { id:message.id,body:message.body,status:message.status,createdAt:message.createdAt,user:{id:user.id,displayName:user.displayName} }
      // Relay the *confirmed* message to everyone in the broadcast room
      // (the sender included — clients dedupe by id and also append locally).
      await realtimeEmit(`broadcast:${id}`, 'chat', relayed).catch(()=>{})
      return jsonOk({ message: relayed },{headers:{'Cache-Control':'private, no-store'}})
    }


    if (action === 'invitation') {
      if(body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the studio.')
      await rateLimit(req,'broadcast-invitation',15,60_000)
      const result=await changeBroadcastInvitation({broadcastId:id,actorId:user.id,email:body.email,action:body.action})
      return jsonOk(result,{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'request-stop') {
      // Stop is a safety operation, including after ownership transfer. It
      // persists intent even if provider certification is disabled, never
      // makes a provider call, and returns no provider identifiers.
      await rateLimit(req,'broadcast-request-stop',12,60_000)
      try {
        const result=await requestOwnedStreamStop(id,user.id)
        return jsonOk(result,{status:result.state==='STOP_PENDING'?202:200,headers:{'Cache-Control':'private, no-store'}})
      } catch(error) {
        if(error instanceof StreamStopRequestError)throw error.code==='FORBIDDEN'?errors.forbidden('Current broadcast owner required.'):errors.conflict('Stream claim changed. Refresh and retry.')
        if(error&&typeof error==='object'&&'code' in error&&error.code==='P2034')throw errors.conflict('Stream claim changed. Refresh and retry.')
        throw error
      }
    }

    if (action === 'start') {
      await requireBroadcastManage(id, user.id)
      const result = await startBroadcast(id, user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'broadcast.start', entityType: 'LiveBroadcast', entityId: id })
      return jsonOk({ ...result, simulated: env.videoProvider === 'simulator', note:'Simulated session started. No real video is being delivered.' },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'end') {
      await requireBroadcastManage(id, user.id)
      const result = await endBroadcast(id,user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'broadcast.end', entityType: 'LiveBroadcast', entityId: id })
      return jsonOk({ ...result, note: 'Simulated session ended. Synthetic replay only.' },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'rotate-key') {
      await requireBroadcastManage(id, user.id)
      const broadcast = await db.liveBroadcast.findUnique({ where: { id } })
      if (!broadcast) throw errors.notFound('Broadcast not found.')
      const rotated = await rotateStreamKey(id,user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'broadcast.rotate_key', entityType: 'LiveBroadcast', entityId: id })
      return jsonOk({...rotated,note:'Previous simulated key replaced. No real ingest connection.'},{headers:{'Cache-Control':'private, no-store'}})
    }

    if (action === 'chat-moderate') {
      // Organizer-only moderation: hide / flag / restore a chat message.
      // The viewer feed receives a realtime chat:moderated event so removals
      // land without a refresh (GET history already filters by status).
      await requireBroadcastManage(id, user.id)
      await rateLimit(req, 'chat-moderate', 60, 60_000)
      const messageId = String(body.messageId ?? '')
      const status = String(body.status ?? '')
      if (!messageId) throw errors.badRequest('messageId is required.')
      const message = await moderateChatMessage({ broadcastId: id, messageId, status })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: `broadcast.chat_${status.toLowerCase()}`, entityType: 'ChatMessage', entityId: messageId, after: { broadcastId: id, status } })
      return jsonOk({ message })
    }

    throw errors.notFound('Unknown broadcast action.')
  })
}
