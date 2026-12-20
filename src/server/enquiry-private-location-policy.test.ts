import {test,expect} from 'bun:test'
import {parsePrivateLocation,parsePrivatePoint,privateDeadline,sealPoint,openPoint} from './enquiry-private-location-policy'
const now=Date.parse('2026-12-20T12:00:00Z'),point={latitude:5.712345,longitude:-.012345,accuracy:12,capturedAt:now},sessionId='a'.repeat(32),secret='s'.repeat(48)
test('explicit consent and fresh accurate Ghana fix only',()=>{
 expect(parsePrivateLocation({action:'START',consent:true,point},now)).toEqual({action:'START',consent:true,point})
 for(const bad of [{...point,latitude:99},{...point,accuracy:201},{...point,capturedAt:now-31000},{...point,longitude:NaN},{...point,extra:1}])expect(()=>parsePrivatePoint(bad,now)).toThrow()
 expect(()=>parsePrivateLocation({action:'START',consent:false,point},now)).toThrow()
 expect(()=>parsePrivateLocation({action:'HEARTBEAT',sessionId:'invalid',point},now)).toThrow()
 expect(parsePrivateLocation({action:'STOP',sessionId},now)).toEqual({action:'STOP',sessionId})
})
test('lease never exceeds quote, availability, sixty seconds or fifteen minutes',()=>{
 const d=(n:number)=>new Date(now+n)
 expect(privateDeadline(d(0),d(0),d(999999),d(999999))?.getTime()).toBe(now+60000)
 expect(privateDeadline(d(0),d(0),d(4000),d(999999))?.getTime()).toBe(now+4000)
 expect(privateDeadline(d(0),d(0),d(999999),d(2000))?.getTime()).toBe(now+2000)
 expect(privateDeadline(d(-900000),d(0),d(999999),d(999999))).toBeNull()
})
test('encrypted point is authenticated and bound to enquiry and session',()=>{
 const sealed=sealPoint(point,secret,'enquiry',sessionId)
 expect(sealed.includes(String(point.latitude))).toBe(false)
 expect(openPoint(sealed,secret,'enquiry',sessionId,now)).toEqual(point)
 expect(()=>openPoint(sealed,secret,'other',sessionId,now)).toThrow()
 expect(()=>openPoint(sealed,secret,'enquiry','b'.repeat(32),now)).toThrow()
 expect(()=>openPoint(sealed,'x'.repeat(48),'enquiry',sessionId,now)).toThrow()
 expect(sealPoint(point,secret,'enquiry',sessionId)).not.toBe(sealed)
})
