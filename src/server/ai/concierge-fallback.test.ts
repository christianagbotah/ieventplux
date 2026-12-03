import {expect,test} from 'bun:test'
import {catalogueConciergeReply,conciergeLocalIntent} from './concierge-fallback'
test('catalogue fallback labels itself and does not claim reservations or private account status',()=>{
 const event={title:'Fictional conference',city:'Accra',startsAt:new Date('2026-12-20')}
 expect(catalogueConciergeReply([event],'conference')).toContain('not AI-generated')
 expect(catalogueConciergeReply([event],'conference')).toContain('Fictional conference')
 expect(catalogueConciergeReply([],'conference')).toContain('No matching')
 expect(catalogueConciergeReply([event],'refund my order')).not.toContain('Fictional conference')
})

test('generic ticket discovery remains a catalogue query; account help stays local',()=>{
 const event={title:'Fictional conference',city:'Accra',startsAt:new Date('2026-12-20')}
 for(const q of ['free tickets in Accra','conference tickets this weekend','paid events','ticket prices']) {
  expect(conciergeLocalIntent(q)).toBe('CATALOGUE')
  expect(catalogueConciergeReply([event],q)).toContain(event.title)
 }
 for(const q of ['refund my order','my tickets','payment failed','checkout pending','password reset','verification code','payout status']){
  expect(conciergeLocalIntent(q)).toBe('SUPPORT')
  expect(catalogueConciergeReply([event],q)).not.toContain(event.title)
 }
 expect(conciergeLocalIntent('Hello!')).toBe('GREETING')
 expect(catalogueConciergeReply([event],'Hello!')).toContain('Tell me your preferred city')
})
