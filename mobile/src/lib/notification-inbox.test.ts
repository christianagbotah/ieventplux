import {expect,test} from 'bun:test'
import {alertDestination,mergeAlerts} from './notification-inbox'
test('reminder and waitlist links resolve into native destinations',()=>{
 expect(alertDestination('#/personal-meetings')).toEqual({screen:'PersonalMeetings'})
 expect(alertDestination('#/personal-meetings?invite=secret')).toBeNull()
 const id='personal-12345678-1234-1234-1234-123456789abc';expect(alertDestination('#/personal-meetings/'+id)).toEqual({screen:'PersonalMeetings',meetingId:id});expect(alertDestination('#/personal-meetings/'+id+'?invite=secret')).toBeNull();expect(alertDestination('#/personal-meetings/'+id+'/extra')).toBeNull()
 expect(alertDestination('#/me?tab=tickets')).toEqual({screen:'MyTickets',segment:'tickets'})
 expect(alertDestination('#/event/invite-only-event_123')).toEqual({screen:'EventDetail',eventId:'invite-only-event_123'})
 expect(alertDestination('/me?tab=orders')).toEqual({screen:'MyTickets',segment:'orders'})
 expect(alertDestination('#/shop/local-store')).toEqual({screen:'MarketplaceStore',slug:'local-store'})
 expect(alertDestination('#/shop/a%2Fb')).toBeNull()
 expect(alertDestination('#/messages/private_123')).toEqual({screen:'DirectMessages',id:'private_123'})
 expect(alertDestination('#/messages/a%2Fb')).toBeNull()
})
test('external, encoded and unsupported links never become navigable',()=>{
 for(const path of ['https://example.com/event/a','//example.com/event/a','javascript:alert(1)','#/event/../admin','#/event/a%2Fb','#/event/a?token=x','#/admin','#/me?tab=profile',null])expect(alertDestination(path)).toBeNull()
})
test('overlapping paginated pages retain unique server IDs',()=>{
 expect(mergeAlerts([{id:'a'},{id:'b'}],[{id:'b'},{id:'c'},{id:'c'}])).toEqual([{id:'a'},{id:'b'},{id:'c'}])
})
