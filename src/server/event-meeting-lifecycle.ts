import { db } from '../lib/db'

/** Serialize call start with scheduled event completion on the parent Event row.
 * Lock order is Event then EventMeeting in both transitions. */
export async function startEventMeeting(eventId: string, meetingId: string, now = new Date()): Promise<'started' | 'already-live' | 'unavailable'> {
  return db.$transaction(async tx => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`
    if (locked.length !== 1) return 'unavailable'
    const event = await tx.event.findFirst({
      where: { id: eventId, status: { in: ['PUBLISHED', 'LIVE'] }, deletedAt: null, org: { status: 'ACTIVE', deletedAt: null } },
      select: { meeting: { select: { id: true, status: true } } },
    })
    if (!event?.meeting || event.meeting.id !== meetingId) return 'unavailable'
    if (event.meeting.status === 'LIVE') return 'already-live'
    const changed = await tx.eventMeeting.updateMany({
      where: { id: meetingId, eventId, status: { in: ['SCHEDULED', 'ENDED'] } },
      data: { status: 'LIVE', startedAt: now, endedAt: null },
    })
    return changed.count === 1 ? 'started' : 'unavailable'
  })
}

/** The conditional parent update takes the same row lock as startEventMeeting.
 * A postponed or extended event is not ended by a stale lifecycle scan. */
export async function endDueEvent(eventId: string, cutoff: Date, now = new Date()): Promise<boolean> {
  return db.$transaction(async tx => {
    const changed = await tx.event.updateMany({
      where: { id: eventId, status: { in: ['PUBLISHED', 'LIVE'] }, endsAt: { lt: cutoff } },
      data: { status: 'ENDED' },
    })
    if (changed.count !== 1) return false
    await tx.liveBroadcast.updateMany({ where: { eventId, status: 'LIVE' }, data: { status: 'ENDED', endedAt: now } })
    await tx.eventMeeting.updateMany({ where: { eventId, status: 'LIVE' }, data: { status: 'ENDED', endedAt: now } })
    return true
  })
}

// Reconcile historical inconsistencies left by older event lifecycle releases.
// This is not an inactivity timeout: the parent event must already be terminal.
// Personal meetings and external broadcast provider state are never modified.
export async function reconcileEndedEventMeeting(eventId:string,cutoff:Date,now=new Date()):Promise<boolean>{
 return db.$transaction(async tx=>{
  const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`
  if(locked.length!==1)return false
  const event=await tx.event.findFirst({where:{id:eventId,status:'ENDED',endsAt:{lt:cutoff}},select:{id:true,meeting:{select:{id:true,status:true}}}})
  if(!event?.meeting||event.meeting.status!=='LIVE')return false
  const changed=await tx.eventMeeting.updateMany({where:{id:event.meeting.id,eventId,status:'LIVE'},data:{status:'ENDED',endedAt:now}})
  if(changed.count!==1)return false
  await tx.auditLog.create({data:{actorLabel:'event-lifecycle',action:'meeting.reconcile.ended-event',entityType:'EventMeeting',entityId:event.meeting.id,before:JSON.stringify({status:'LIVE',eventId}),after:JSON.stringify({status:'ENDED',reason:'PARENT_EVENT_ENDED',endedAt:now.toISOString()})}})
  return true
 })
}
