import {expect,test} from 'bun:test'
import {canEnquireProvider,enquiryOptions} from './service-enquiry-options'
const now=new Date('2026-12-02T12:00:00Z')
const anchor={id:'carpentry',ownerId:'seller',displayName:'Craft services',community:'Tema',category:'CARPENTRY',country:'GH',published:true,reviewStatus:'APPROVED',jurisdictionApproved:true,credentialValidUntil:null,availabilityState:'OFFLINE',availableUntil:null,lastConfirmedAt:null,owner:{status:'ACTIVE',deletedAt:null,emailVerifiedAt:now}}
test('only approved published services owned by selected provider, anchor first, deduplicated',()=>{
 const items=enquiryOptions(anchor,[anchor,{...anchor,id:'cleaning',category:'CLEANING'},{...anchor,id:'foreign',ownerId:'other'},{...anchor,id:'unpublished',published:false},{...anchor,id:'regulated',category:'ELECTRICAL'},{...anchor,id:'pending',reviewStatus:'PENDING'},{...anchor,id:'unknown',category:'UNKNOWN'}],'customer',now)
 expect(items.map(x=>x.id)).toEqual(['carpentry','cleaning'])
 expect(items[0]).toEqual({id:'carpentry',category:'CARPENTRY',displayName:'Craft services',community:'Tema',availability:'UNCONFIRMED'})
 expect(JSON.stringify(items)).not.toContain('ownerId')
})
test('unavailable anchor, own provider, inactive and unverified owner fail closed',()=>{
 for(const p of [{...anchor,published:false},{...anchor,reviewStatus:'SUSPENDED'},{...anchor,owner:{...anchor.owner,status:'SUSPENDED'}},{...anchor,owner:{...anchor.owner,emailVerifiedAt:null}},{...anchor,owner:{...anchor.owner,deletedAt:now}},{...anchor,country:'NG'}]){
  expect(canEnquireProvider(p,'customer',now)).toBe(false)
  expect(enquiryOptions(p,[anchor],'customer',now)).toEqual([])
 }
 expect(enquiryOptions(anchor,[anchor],'seller',now)).toEqual([])
})
