import {expect,test} from 'bun:test'
import {effectiveTicketStatus,ticketStatusLabel,matchesTicketFilter,emptyTicketFilter,ticketFilterBounds} from './ticket-lifecycle'
const now=Date.parse('2026-12-20T12:00:00Z')
const event={title:'Tema concert',status:'PUBLISHED',startsAt:'2026-12-20T10:00:00Z',endsAt:'2026-12-20T13:00:00Z'}
const t={status:'VALID',event}
test('unused ticket expires exactly at event end; terminal state remains authoritative',()=>{
 expect(effectiveTicketStatus(t,now)).toBe('VALID')
 expect(effectiveTicketStatus(t,Date.parse(event.endsAt))).toBe('EXPIRED')
 for(const status of ['CHECKED_IN','REFUNDED','REVOKED','TRANSFERRED'])expect(effectiveTicketStatus({...t,status},Date.parse(event.endsAt))).toBe(status)
 expect(ticketStatusLabel('CHECKED_IN')).toBe('Used')
})
test('event cancellation, postponement and early ending invalidate admission',()=>{
 for(const [status,expected] of [['CANCELLED','CANCELLED'],['POSTPONED','POSTPONED'],['ENDED','EXPIRED']])expect(effectiveTicketStatus({...t,event:{...event,status}},now)).toBe(expected)
 expect(effectiveTicketStatus({...t,event:{...event,deletedAt:new Date()}},now)).toBe('CANCELLED')
})
test('event, month, year and status filters combine',()=>{
 expect(matchesTicketFilter(t,{...emptyTicketFilter,query:'tema',status:'VALID',year:'2026',month:'12'},now)).toBe(true)
 expect(matchesTicketFilter(t,{...emptyTicketFilter,query:'tema',status:'EXPIRED',year:'2026',month:'12'},now)).toBe(false)
 expect(matchesTicketFilter(t,{...emptyTicketFilter,query:'tema',status:'VALID',year:'2026',month:'11'},now)).toBe(false)
})
test('date boundaries and invalid filters',()=>{
 expect(ticketFilterBounds({...emptyTicketFilter,year:'2026',month:'12'}).lt?.toISOString()).toBe('2027-01-01T00:00:00.000Z')
 expect(matchesTicketFilter(t,{...emptyTicketFilter,from:'2026-12-20',to:'2026-12-20'},now)).toBe(true)
 expect(()=>ticketFilterBounds({...emptyTicketFilter,month:'12'})).toThrow()
 expect(()=>ticketFilterBounds({...emptyTicketFilter,from:'2026-02-30'})).toThrow()
})
