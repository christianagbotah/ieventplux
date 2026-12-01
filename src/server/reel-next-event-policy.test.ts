import {test,expect} from 'bun:test'
import {publicNextEvent} from './reel-next-event-policy'
const now=new Date('2026-12-01'),e={id:'next',slug:'next-event',title:'Next event',orgId:'o',visibility:'PUBLIC',status:'PUBLISHED',deletedAt:null,startsAt:new Date('2026-12-02'),org:{status:'ACTIVE',deletedAt:null}}
test('next event is a current, publicly eligible event of the same organization',()=>{
 expect(publicNextEvent(e,'o','old',now)).toEqual({id:e.id,slug:e.slug,title:e.title})
 expect(publicNextEvent(null,'o','old',now)).toBeNull()
 for(const patch of [{id:'old'},{orgId:'other'},{visibility:'INVITE_ONLY'},{visibility:'UNLISTED'},{status:'DRAFT'},{status:'CANCELLED'},{status:'ENDED'},{deletedAt:now},{startsAt:now},{org:{status:'SUSPENDED',deletedAt:null}},{org:{status:'ACTIVE',deletedAt:now}}])expect(publicNextEvent({...e,...patch},'o','old',now)).toBeNull()
})
