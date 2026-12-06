import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8')
test('scheduled event completion rechecks cutoff and ends live broadcast and meeting in the same transaction',()=>{
 const source=read('./jobs/handlers.ts')
 const start=source.indexOf('const ended = await db.$transaction(async tx => {',source.indexOf('async function handleEventLifecycle'))
 const end=source.indexOf('if (ended) endedEvents++',start)
 expect(start).toBeGreaterThan(-1)
 expect(end).toBeGreaterThan(start)
 const transition=source.slice(start,end)
 expect(transition).toContain("status: { in: ['PUBLISHED', 'LIVE'] }, endsAt: { lt: endedCutoff }")
 expect(transition).toContain('if (changed.count !== 1) return false')
 for(const model of ['liveBroadcast','eventMeeting'])expect(transition).toContain("tx."+model+".updateMany({ where: { eventId: e.id, status: 'LIVE' }, data: { status: 'ENDED', endedAt: now } })")
 expect(transition).not.toContain('personalMeeting')
})
test('starting an event call rechecks that the event and organization are eligible',()=>{
 const source=read('../app/api/v1/meetings/[id]/[action]/route.ts')
 expect(source).toContain("event: { status: { in: ['PUBLISHED', 'LIVE'] }, deletedAt: null, org: { status: 'ACTIVE', deletedAt: null } }")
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
