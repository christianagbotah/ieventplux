import {test,expect} from 'bun:test'
import {parsePresenceAction,presenceDeadline,presenceEligible} from './service-presence-policy'
import type {ProviderState} from './service-provider-lifecycle'
const now=new Date('2026-12-20T10:00:00Z'),availableUntil=new Date(now.getTime()+900000),sessionId='a'.repeat(32)
test('presence requires explicit consent, coarse Ghana GPS and opaque session identity',()=>{
 expect(parsePresenceAction({action:'START',consent:true,latitude:5.7,longitude:-.03}).action).toBe('START')
 expect(parsePresenceAction({action:'STOP',sessionId})).toEqual({action:'STOP',sessionId})
 expect(parsePresenceAction({action:'HEARTBEAT',sessionId,latitude:5.7,longitude:-.03}).action).toBe('HEARTBEAT')
 for(const v of [{action:'START',consent:false,latitude:5.7,longitude:-.03},{action:'START',consent:true,latitude:5.701,longitude:-.03},{action:'HEARTBEAT',sessionId:'bad',latitude:5.7,longitude:-.03},{action:'STOP',sessionId,latitude:5.7}])expect(()=>parsePresenceAction(v)).toThrow()
})
test('90-second lease never outlives availability or 15-minute explicit session',()=>{
 expect(presenceDeadline(now,now,availableUntil)?.getTime()).toBe(now.getTime()+90000)
 const late=new Date(now.getTime()+880000)
 expect(presenceDeadline(now,late,availableUntil)?.getTime()).toBe(availableUntil.getTime())
 expect(presenceDeadline(now,availableUntil,availableUntil)).toBeNull()
 expect(presenceDeadline(now,now,new Date(now.getTime()+1000))?.getTime()).toBe(now.getTime()+1000)
})
test('only an approved, published, currently available unregulated Ghana provider can share',()=>{
 const p:ProviderState={country:'GH',category:'BARBER',reviewStatus:'APPROVED',published:true,jurisdictionApproved:true,credentialValidUntil:null,availabilityState:'AVAILABLE',availableUntil,lastConfirmedAt:now}
 expect(presenceEligible(p,now)).toBe(true)
 for(const invalid of [{...p,category:'TAXI',credentialValidUntil:availableUntil},{...p,published:false},{...p,country:'NG'},{...p,availabilityState:'OFFLINE'},{...p,availableUntil:now},{...p,reviewStatus:'PENDING'}])expect(presenceEligible(invalid,now)).toBe(false)
})
