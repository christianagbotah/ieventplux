import {expect,test} from 'bun:test'
import {alertDestination,mergeAlerts,nextAlertCursor} from './notification-inbox'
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
test('purchase alerts resolve only exact private request IDs and preserve legacy storefront alerts',()=>{
 expect(alertDestination('#/purchase-requests/qa-123')).toEqual({screen:'PurchaseRequests',id:'qa-123'})
 expect(alertDestination('/purchase-requests/request_1')).toEqual({screen:'PurchaseRequests',id:'request_1'})
 for(const path of ['#/purchase-requests','#/purchase-requests/../admin','#/purchase-requests/a%2Fb','#/purchase-requests/id?token=x','#/purchase-requests/id/extra','#/purchase-requests/'+ 'a'.repeat(101),'https://evil.example/purchase-requests/id'])expect(alertDestination(path)).toBeNull()
})
test('overlapping paginated pages retain unique server IDs',()=>{
 expect(mergeAlerts([{id:'a'},{id:'b'}],[{id:'b'},{id:'c'},{id:'c'}])).toEqual([{id:'a'},{id:'b'},{id:'c'}])
})

test('notification cursor follows the last row and cannot repeat or escape the history',()=>{
 const page={items:[{id:'a'},{id:'b'}],hasMore:true,nextCursor:'b'}
 expect(nextAlertCursor(page,null)).toBe('b')
 expect(nextAlertCursor({...page,hasMore:false,nextCursor:null},'b')).toBeNull()
 for(const nextCursor of [null,'a','../x','b?token=x'])expect(()=>nextAlertCursor({...page,nextCursor},null)).toThrow()
 expect(()=>nextAlertCursor(page,'b')).toThrow()
})
test('payment and refund alerts target the exact order receipt, not a payment-return banner',()=>{
 expect(alertDestination('#/order/ORD-012345ABCD')).toEqual({screen:'MyTickets',segment:'orders',receiptRef:'ORD-012345ABCD'})
 for(const path of ['#/order/ORD-012345ABCD-A1','#/order/ORD-012345ABCD?token=x','#/order/../admin','#/order/ORD-012345ABCD/extra','https://evil.invalid/order/ORD-012345ABCD'])expect(alertDestination(path)).toBeNull()
})
test('service alerts open only the exact internal enquiry workspace',()=>{
 expect(alertDestination('/services/enquiries')).toEqual({screen:'ServiceEnquiries'})
 expect(alertDestination('#/services/enquiries')).toEqual({screen:'ServiceEnquiries'})
 expect(alertDestination('/services/enquiries?provider=untrusted')).toBeNull()
 expect(alertDestination('https://example.invalid/services/enquiries')).toBeNull()
})

test('organizer reservation alert targets exact organization and event orders',()=>{
 expect(alertDestination('#/organizer?tab=orders&orgId=org_123&eventId=event-456')).toEqual({screen:'EventManagement',orgId:'org_123',eventId:'event-456',initialTab:'orders'})
 for(const link of ['#/organizer?tab=orders&orgId=org_123','#/organizer?tab=orders&orgId=org_123&eventId=event-456&orgId=other','#/organizer?tab=orders&orgId=a%2Fb&eventId=event-456','#/organizer?tab=orders&orgId=org_123&eventId=event-456#extra','https://evil.invalid/organizer?tab=orders&orgId=org_123&eventId=event-456','#/organizer?tab=finance&orgId=org_123&eventId=event-456'])expect(alertDestination(link)).toBeNull()
})

test('broadcast invitations navigate only to the exact protected native broadcast',()=>{
 expect(alertDestination('#/broadcast/stream_123')).toEqual({screen:'Broadcast',broadcastId:'stream_123'})
 for(const link of ['#/broadcast/../admin','#/broadcast/a%2Fb','#/broadcast/id?token=x','#/broadcast/id/extra','https://evil.invalid/broadcast/id'])expect(alertDestination(link)).toBeNull()
})
