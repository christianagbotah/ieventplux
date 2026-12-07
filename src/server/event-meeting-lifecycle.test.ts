import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8')
test('scheduled event completion rechecks cutoff and ends live broadcast and meeting in the same transaction',()=>{
 const source=read('./event-meeting-lifecycle.ts')
 const transition=source.slice(source.indexOf('export async function endDueEvent'))
 expect(transition).toContain("status: { in: ['PUBLISHED', 'LIVE'] }, endsAt: { lt: cutoff }")
 expect(transition).toContain('if (changed.count !== 1) return false')
 for(const model of ['liveBroadcast','eventMeeting'])expect(transition).toContain("tx."+model+".updateMany({ where: { eventId, status: 'LIVE' }, data: { status: 'ENDED', endedAt: now } })")
 expect(transition).not.toContain('personalMeeting')
 expect(read('./jobs/handlers.ts')).toContain('await endDueEvent(e.id, endedCutoff, now)')
})
test('call start locks the parent event before reading eligibility or changing the meeting',()=>{
 const source=read('./event-meeting-lifecycle.ts')
 const lock=source.indexOf('FOR UPDATE'),check=source.indexOf('tx.event.findFirst'),write=source.indexOf('tx.eventMeeting.updateMany')
 expect(lock).toBeGreaterThan(-1);expect(check).toBeGreaterThan(lock);expect(write).toBeGreaterThan(check)
 expect(source).toContain("status: { in: ['PUBLISHED', 'LIVE'] }, deletedAt: null, org: { status: 'ACTIVE', deletedAt: null }")
 expect(read('../app/api/v1/meetings/[id]/[action]/route.ts')).toContain('await startEventMeeting(meeting.eventId, id)')
})
test('web hosts have an independent end action outside media with explicit confirmation',()=>{
 const event=read('../portal/views/MeetingView.tsx'),personal=read('../portal/views/PersonalMeetings.tsx')
 for(const source of [event,personal]){
  expect(source).toContain('End live meeting')
  expect(source).toContain('End meeting for everyone?')
  expect(source).toContain('usePortal.getState().user?.id')
 }
 expect(event).toContain("data?.access.canManage && meeting.status === 'LIVE'")
 expect(personal).toContain("detail.access.canManage&&detail.meeting.status==='LIVE'")
})

test('historical reconciliation requires an already ended parent and locks before changing its call',()=>{
 const source=read('./event-meeting-lifecycle.ts').split('export async function reconcileEndedEventMeeting')[1]!
 expect(source.indexOf('FOR UPDATE')).toBeLessThan(source.indexOf('tx.event.findFirst'))
 expect(source).toContain("status:'ENDED',endsAt:{lt:cutoff}")
 expect(source).toContain("event.meeting.status!=='LIVE'")
 expect(source).toContain("where:{id:event.meeting.id,eventId,status:'LIVE'}")
 expect(source).toContain("action:'meeting.reconcile.ended-event'")
 expect(source).not.toContain('tx.personalMeeting')
 expect(source).not.toContain('tx.liveBroadcast')
 expect(read('./jobs/handlers.ts')).toContain('await reconcileEndedEventMeeting(e.id,endedCutoff,now)')
})
