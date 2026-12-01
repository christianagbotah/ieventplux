import {expect,test} from 'bun:test'
import {broadcastEventReadable,broadcastMetadataSelect,liveOrReplay} from './broadcast-read-policy'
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
