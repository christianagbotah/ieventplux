import {expect,test} from 'bun:test'
import {catalogueConciergeReply} from './concierge-fallback'
test('catalogue fallback labels itself and does not claim reservations or private account status',()=>{
 const event={title:'Fictional conference',city:'Accra',startsAt:new Date('2026-12-20')}
 expect(catalogueConciergeReply([event],'conference')).toContain('not AI-generated')
 expect(catalogueConciergeReply([event],'conference')).toContain('Fictional conference')
 expect(catalogueConciergeReply([],'conference')).toContain('No matching')
 expect(catalogueConciergeReply([event],'refund my order')).not.toContain('Fictional conference')
})
