import {mayAdmitViewer,simulatorBroadcastAllowed} from '../stream-admission-policy'
import { db } from '../../lib/db'
import { errors } from '../api'
import { playbackToken, streamKey } from '../ids'
import { sha256 } from '../auth'
import { env } from '../env'
import {Prisma} from '@prisma/client'
import {orgCan} from '../permissions'
import {canStartBroadcast} from '../broadcast-studio-policy'
import {requireReadableBroadcast,currentViewerAccess} from '../broadcast-read-access'
import {liveOrReplay} from '../broadcast-read-policy'

/**
 * Live broadcasting: entitlement enforcement, short-lived protected playback
 * sessions, ingest key lifecycle. Delivery rides the video adapter —
 * Cloudflare Stream when configured, otherwise the explicitly-labelled
 * synthetic stream (see docs/PROVIDER_CAPABILITIES.md).
 */

const PLAYBACK_TTL_MS = 10 * 60 * 1000
// A viewer counts against the room capacity while their playback session is
// heartbeat-fresh within this window (the client heartbeats every 60s; the
// PLAYBACK_CLEANUP worker sweeps sessions that stop refreshing).
const ACTIVE_VIEWER_WINDOW_MS = 2 * 60 * 1000

export async function issuePlayback(params: { broadcastId: string; userId: string; ip?: string | null }) {
  if(env.videoProvider!=='simulator')throw errors.unavailable('VIDEO_DELIVERY_UNAVAILABLE','Real streaming lifecycle is not verified yet.')
  return studioTransaction(async tx=>{
  const context=await requireReadableBroadcast(params.broadcastId,params.userId,tx)
  if(!await currentViewerAccess(context.row,params.userId,tx))throw errors.forbidden('Viewing access is required.')
  const broadcast = await tx.liveBroadcast.findUnique({ where: { id: params.broadcastId }, include: { event: true } })
  if (!broadcast) throw errors.notFound('Broadcast not found.')
  if(!simulatorBroadcastAllowed(env.videoProvider,Boolean(await tx.streamProviderClaim.findUnique({where:{broadcastId:broadcast.id},select:{broadcastId:true}}))))throw errors.unavailable('VIDEO_DELIVERY_UNAVAILABLE','Provider-bound broadcasts cannot use synthetic playback.')

  const isReplay = broadcast.status === 'ENDED'
  if (broadcast.status === 'FAILED') throw errors.conflict('This broadcast failed and is not available for viewing.')
  if (!isReplay && broadcast.status !== 'LIVE') throw errors.conflict('This broadcast is not live yet.')
  if (isReplay && broadcast.recordingStatus !== 'AVAILABLE') {
    throw errors.conflict('Replay for this broadcast is not available yet.')
  }

  // Live rooms enforce the organizer's viewerCapacity (distinct heartbeat-fresh
  // viewers). Replays are on-demand and carry no shared-room pressure, so the
  // cap does not apply. Serializable admission prevents concurrent last-seat oversubscription.
  if (!isReplay) {
    const activeViewers = await tx.playbackSession.findMany({
      where: { broadcastId: broadcast.id, revokedAt: null, expiresAt:{gt:new Date()}, lastHeartbeatAt: { gte: new Date(Date.now() - ACTIVE_VIEWER_WINDOW_MS) } },
      select: { userId: true },
      distinct: ['userId'],
    })
    if (!mayAdmitViewer(activeViewers.map(v=>v.userId),params.userId,broadcast.viewerCapacity)) {
      throw new (await import('../api')).ApiError(
        'ROOM_FULL',
        `This broadcast is at capacity (${broadcast.viewerCapacity} viewers). Try again when a seat frees up.`,
        409,
      )
    }
  }

  // Free broadcasts follow the event's privacy policy (public/unlisted/invited).
  let entitlementId: string | null = null

  if (broadcast.accessPolicy !== 'FREE') {
    const entitlement = await resolveEntitlement(broadcast, params.userId,tx)
    if (!entitlement) {
      throw new (await import('../api')).ApiError(
        'ENTITLEMENT_REQUIRED',
        broadcast.accessPolicy === 'PAID'
          ? 'This broadcast requires a paid viewing pass or a ticket that includes online access.'
          : broadcast.accessPolicy === 'TICKET_HOLDERS'
            ? 'This broadcast is for ticket holders whose ticket includes online access.'
            : 'This broadcast is invitation-only.',
        402
      )
    }
    if (entitlement.status !== 'ACTIVE') throw errors.forbidden('Your viewing access is no longer active.')
    if (entitlement.expiresAt && entitlement.expiresAt < new Date()) throw errors.forbidden('Your viewing pass has expired.')
    entitlementId = entitlement.id
  }

  const token = playbackToken()
  const session = await tx.playbackSession.create({
    data: {
      broadcastId: broadcast.id,
      userId: params.userId,
      entitlementId,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + PLAYBACK_TTL_MS),
      ip: params.ip?.slice(0, 64) ?? null,
    },
  })
  return {
    playbackToken: token,
    expiresAt: session.expiresAt.toISOString(),
    mode: isReplay ? ('REPLAY' as const) : ('LIVE' as const),
    delivery: 'SYNTHETIC' as const,
    deliveryNote: 'Synthetic stream — Cloudflare Stream credentials are not configured; entitlement and session enforcement are fully active.',
  }
  })
}

export async function verifyPlayback(broadcastId: string, token: string,userId:string) {
  // A stale heartbeat may be a new admission: recheck access and capacity
  // atomically with renewal, using the same distinct-user rule as issuance.
  return studioTransaction(async tx=>{
    const session=await tx.playbackSession.findUnique({where:{tokenHash:sha256(token)}})
    if(!session||session.broadcastId!==broadcastId||session.userId!==userId)return {ok:false as const,reason:'INVALID' as const}
    if(!simulatorBroadcastAllowed(env.videoProvider,Boolean(await tx.streamProviderClaim.findUnique({where:{broadcastId},select:{broadcastId:true}}))))return {ok:false as const,reason:'REVOKED' as const}
    if(session.revokedAt)return {ok:false as const,reason:'REVOKED' as const}
    const now=new Date()
    if(session.expiresAt<=now)return {ok:false as const,reason:'EXPIRED' as const}
    const context=await requireReadableBroadcast(broadcastId,userId,tx).catch(()=>null)
    if(!context||!liveOrReplay(context.row.status,context.row.recordingStatus)||!await currentViewerAccess(context.row,userId,tx))return {ok:false as const,reason:'REVOKED' as const}
    if(context.row.status==='LIVE'){
      const broadcast=await tx.liveBroadcast.findUnique({where:{id:broadcastId},select:{viewerCapacity:true}})
      if(!broadcast)return {ok:false as const,reason:'REVOKED' as const}
      const active=await tx.playbackSession.findMany({where:{broadcastId,revokedAt:null,expiresAt:{gt:now},lastHeartbeatAt:{gte:new Date(now.getTime()-ACTIVE_VIEWER_WINDOW_MS)}},select:{userId:true},distinct:['userId']})
      if(!mayAdmitViewer(active.map(v=>v.userId),userId,broadcast.viewerCapacity))return {ok:false as const,reason:'ROOM_FULL' as const}
    }
    const updated=await tx.playbackSession.updateMany({where:{id:session.id,userId,revokedAt:null,expiresAt:{gt:new Date()}},data:{lastHeartbeatAt:new Date()}})
    if(updated.count!==1)return {ok:false as const,reason:'REVOKED' as const}
    return {ok:true as const,session}
  })
}


export async function resolveEntitlement(broadcast: { id: string; eventId: string; accessPolicy: string; priceMinor: number | null }, userId: string,client:Prisma.TransactionClient=db) {
  const direct = await client.viewingEntitlement.findUnique({ where: { userId_broadcastId: { userId, broadcastId: broadcast.id } } })
  if (direct) return direct
  // Ticket-benefit resolution: a ticket grants online access only when its product
  // explicitly includes it (virtual/hybrid kinds or includesVirtualAccess flag).
  const ticket = await client.ticket.findFirst({
    where: {
      userId,
      eventId: broadcast.eventId,
      status: {in:['VALID','CHECKED_IN']},
      ticketType: { OR: [{ includesVirtualAccess: true }, { kind: { in: ['VIRTUAL', 'HYBRID'] } }] },
    },
  })
  if (ticket && (broadcast.accessPolicy === 'TICKET_HOLDERS' || broadcast.accessPolicy === 'PAID')) {
    return client.viewingEntitlement.upsert({where:{userId_broadcastId:{userId,broadcastId:broadcast.id}},create:{userId,broadcastId:broadcast.id,kind:'TICKET_BENEFIT',status:'ACTIVE',expiresAt:null},update:{}})
  }
  return null
}

// The real provider lifecycle is not implemented. Never issue pretend live
// ingest credentials or claim a provider recording exists.
function simulatorOnly(){if(env.videoProvider!=='simulator')throw errors.unavailable('VIDEO_DELIVERY_UNAVAILABLE','Real streaming lifecycle is not verified yet.')}
async function studioTransaction<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>){
 try{return await db.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 catch(e){if(e&&typeof e==='object'&&'code'in e&&String(e.code)==='P2034')throw errors.conflict('Broadcast changed. Refresh the studio.');throw e}
}
async function studioRow(tx:Prisma.TransactionClient,broadcastId:string,userId:string){
 const row=await tx.liveBroadcast.findUnique({where:{id:broadcastId},include:{event:{include:{org:{select:{status:true,deletedAt:true}}}}}})
 if(!row||row.event.deletedAt||row.event.org.deletedAt)throw errors.notFound('Broadcast not found.')
 if(!simulatorBroadcastAllowed(env.videoProvider,Boolean(await tx.streamProviderClaim.findUnique({where:{broadcastId},select:{broadcastId:true}}))))throw errors.unavailable('VIDEO_DELIVERY_UNAVAILABLE','Provider-bound broadcasts cannot use simulated studio controls.')
 const member=await tx.membership.findFirst({where:{orgId:row.event.orgId,userId,acceptedAt:{not:null}},select:{role:true}})
 if(!member||!orgCan(member.role,'broadcast:manage'))throw errors.forbidden('Broadcast management requires an accepted organizer role.')
 return row
}
export async function rotateStreamKey(broadcastId:string,userId:string){
 simulatorOnly()
 return studioTransaction(async tx=>{
  const row=await studioRow(tx,broadcastId,userId)
  if(row.status!=='LIVE'||row.event.org.status!=='ACTIVE'||!['PUBLISHED','LIVE'].includes(row.event.status))throw errors.conflict('Only an active simulated broadcast can rotate its test key.')
  const key=streamKey(),ingestUrl='rtmp://simulated.local:1935/live'
  const result=await tx.liveBroadcast.updateMany({where:{id:row.id,status:'LIVE'},data:{ingestUrl,streamKeyId:'key-'+Date.now(),streamKeyHash:sha256(key)}})
  if(result.count!==1)throw errors.conflict('Broadcast changed.')
  return {id:row.id,status:'LIVE',simulated:true,ingestUrl,streamKey:key}
 })
}
export async function startBroadcast(broadcastId:string,userId:string){
 simulatorOnly()
 return studioTransaction(async tx=>{
  const row=await studioRow(tx,broadcastId,userId)
  if(row.event.org.status!=='ACTIVE'||!canStartBroadcast(row.event.status,row.status,env.videoProvider))throw errors.conflict('Only scheduled broadcasts on published active events can start a simulated session.')
  const key=streamKey(),ingestUrl='rtmp://simulated.local:1935/live'
  const result=await tx.liveBroadcast.updateMany({where:{id:row.id,status:'SCHEDULED'},data:{status:'LIVE',startedAt:new Date(),ingestUrl,streamKeyId:'key-'+Date.now(),streamKeyHash:sha256(key)}})
  if(result.count!==1)throw errors.conflict('Broadcast changed.')
  // No public fanout for synthetic media. Starting a test preview is not
  // evidence that the event itself is live or that a stream is delivered.
  return {id:row.id,status:'LIVE',ingestUrl,streamKey:key,simulated:true}
 })
}
export async function endBroadcast(broadcastId:string,userId:string){
 simulatorOnly()
 return studioTransaction(async tx=>{
  const row=await studioRow(tx,broadcastId,userId)
  if(row.status!=='LIVE')throw errors.conflict('Broadcast is not live.')
  const endedAt=new Date()
  const minutes=row.startedAt?Math.max(1,Math.round((endedAt.getTime()-row.startedAt.getTime())/60000)):0
  const result=await tx.liveBroadcast.updateMany({where:{id:row.id,status:'LIVE'},data:{status:'ENDED',endedAt,minutesUsed:minutes,recordingStatus:'AVAILABLE',recordingUrl:'simulated://replay/'+row.id,streamKeyHash:null,streamKeyId:null,ingestUrl:null}})
  if(result.count!==1)throw errors.conflict('Broadcast changed.')
  await tx.playbackSession.updateMany({where:{broadcastId,revokedAt:null},data:{revokedAt:endedAt}})
  // Ending this broadcast must not cancel an in-person event or another stream.
  return {id:row.id,status:'ENDED',minutes,recordingStatus:'AVAILABLE',simulated:true}
 })
}

// ── Chat moderation ──────────────────────────────────────────────────────────
// ChatMessage.status was modeled (VISIBLE | HIDDEN | FLAGGED) but previously had
// no write path — this closes that loop. Semantics: viewers only ever read
// VISIBLE rows; HIDDEN keeps the row for organizer restore; FLAGGED pulls it
// from the viewer feed pending review (organizers see all three states).
export async function moderateChatMessage(params: { broadcastId: string; messageId: string; status: string }) {
  const message = await db.chatMessage.findUnique({ where: { id: params.messageId } })
  if (!message || message.broadcastId !== params.broadcastId) throw errors.notFound('Chat message not found on this broadcast.')
  if (!['VISIBLE', 'HIDDEN', 'FLAGGED'].includes(params.status)) {
    throw errors.badRequest('Chat moderation status must be VISIBLE, HIDDEN or FLAGGED.')
  }
  const updated = await db.chatMessage.update({
    where: { id: message.id },
    data: { status: params.status },
    include: { user: { select: { id: true, displayName: true } } },
  })
  const { realtimeEmit } = await import('./realtime')
  await realtimeEmit(`broadcast:${params.broadcastId}`, 'chat:moderated', { id: updated.id, status: updated.status })
  return updated
}
