import {expect,test} from 'bun:test'
import {eventContentReadable} from './event-content-policy'
import {calendarText,calendarParameter,calendarFold,calendarEmail,calendarEventUrl} from './event-calendar'
test('public event content requires an active non-deleted organization; staff preview remains scoped',()=>{
 const active={status:'ACTIVE',deletedAt:null}
 for(const status of ['PUBLISHED','LIVE','ENDED','POSTPONED','CANCELLED'])expect(eventContentReadable({status,deletedAt:null,org:active},false)).toBe(true)
 for(const status of ['DRAFT','SCHEDULED','UNKNOWN']){
  expect(eventContentReadable({status,deletedAt:null,org:active},false)).toBe(false)
  expect(eventContentReadable({status,deletedAt:null,org:active},true)).toBe(true)
 }
 for(const status of ['SUSPENDED','PENDING','REJECTED']){
  expect(eventContentReadable({status:'PUBLISHED',deletedAt:null,org:{status,deletedAt:null}},false)).toBe(false)
  expect(eventContentReadable({status:'PUBLISHED',deletedAt:null,org:{status,deletedAt:null}},true)).toBe(true)
 }
 expect(eventContentReadable({status:'PUBLISHED',deletedAt:new Date(),org:active},true)).toBe(false)
 expect(eventContentReadable({status:'PUBLISHED',deletedAt:null,org:{...active,deletedAt:new Date()}},true)).toBe(false)
})
test('calendar serializes attacker-controlled values without creating new properties',()=>{
 expect(calendarText('a\r\nATTENDEE:evil\rb\nc;d,e\\f\u0000')).toBe('a\\nATTENDEE:evil\\nb\\nc\\;d\\,e\\\\f')
 expect(calendarParameter('A"^\r\nB')).toBe("\"A^'^^^nB\"")
})
test('calendar UTF-8 folding and trusted link',()=>{
 const line='SUMMARY:'+'🎉é漢'.repeat(80),folded=calendarFold(line)
 expect(folded.replace(/\r\n /g,'')).toBe(line)
 for(const l of folded.split('\r\n'))expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
 expect(calendarEmail('name+tag@example.org')).toBe('name%2Btag@example.org')
 for(const input of ['a@example.org\r\nATTENDEE:bad','a@example.org;X=Y','',null])expect(calendarEmail(input)).toBeNull()
 expect(calendarEventUrl('https://ieventplux.example/','a/b')).toBe('https://ieventplux.example/#/event/a%2Fb')
 expect(()=>calendarEventUrl('javascript:bad','x')).toThrow()
})
