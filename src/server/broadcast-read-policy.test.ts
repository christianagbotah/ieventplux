import {expect,test} from 'bun:test'
import {broadcastEventReadable,broadcastMetadataSelect,liveOrReplay,restrictedEntitlementKind} from './broadcast-read-policy'
const publicEvent={visibility:'PUBLIC',status:'PUBLISHED',deletedAt:null,org:{status:'ACTIVE',deletedAt:null}}
test('broadcast detail follows event visibility and active organization lifecycle',()=>{
 expect(broadcastEventReadable(publicEvent,false,false)).toBe(true)
 const invited={...publicEvent,visibility:'INVITE_ONLY'}
 expect(broadcastEventReadable(invited,false,false)).toBe(false)
 expect(broadcastEventReadable(invited,false,true)).toBe(true)
 expect(broadcastEventReadable(invited,true,false)).toBe(true)
 expect(broadcastEventReadable({...publicEvent,status:'DRAFT'},false,false)).toBe(false)
 for(const event of [{...publicEvent,deletedAt:new Date()},{...publicEvent,org:{status:'SUSPENDED',deletedAt:null}},{...publicEvent,org:{status:'ACTIVE',deletedAt:new Date()}}])expect(broadcastEventReadable(event,true,true)).toBe(false)
 expect(broadcastEventReadable({...publicEvent,status:'CANCELLED'},false,true)).toBe(false)
})
test('metadata is explicit and excludes stream keys, recording origins and internal creator',()=>{
 for(const field of ['ingestUrl','streamKeyId','streamKeyHash','recordingUrl','createdById'])expect(field in broadcastMetadataSelect).toBe(false)
 expect(liveOrReplay('LIVE','NONE')).toBe(true)
 expect(liveOrReplay('ENDED','AVAILABLE')).toBe(true)
 expect(liveOrReplay('ENDED','PROCESSING')).toBe(false)
 expect(liveOrReplay('SCHEDULED','AVAILABLE')).toBe(false)
})

test('restricted access cannot be bypassed by an entitlement from another policy',()=>{
 expect(restrictedEntitlementKind('INVITED','INVITED')).toBe('INVITED')
 for(const kind of ['PURCHASED','TICKET_BENEFIT',null,'UNKNOWN'])expect(restrictedEntitlementKind('INVITED',kind)).toBe('DENY')
 expect(restrictedEntitlementKind('PAID','PURCHASED')).toBe('PURCHASED')
 expect(restrictedEntitlementKind('PAID','INVITED')).toBe('DENY')
 expect(restrictedEntitlementKind('TICKET_HOLDERS','PURCHASED')).toBe('DENY')
 expect(restrictedEntitlementKind('TICKET_HOLDERS','TICKET_BENEFIT')).toBe('TICKET')
 expect(restrictedEntitlementKind('PAID',null)).toBe('TICKET')
 expect(restrictedEntitlementKind('INVITED','ORG_STAFF')).toBe('STAFF')
 expect(restrictedEntitlementKind('UNKNOWN','ORG_STAFF')).toBe('DENY')
})
