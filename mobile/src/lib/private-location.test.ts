import {test,expect} from 'bun:test'
import {labelRoadEstimate,freshPrivatePoint,privateMapUrl} from './private-location'
const now=Date.parse('2026-12-20T12:00:00Z'),point={latitude:5.7,longitude:-.03,accuracy:10,capturedAt:now}
test('client hides expired and stale precise fixes even if polling fails',()=>{
 const view={point,expiresAt:new Date(now+60_000).toISOString()}
 expect(freshPrivatePoint(view,now)).toEqual(point)
 expect(freshPrivatePoint(view,now+60_000)).toBeNull()
 expect(freshPrivatePoint({...view,expiresAt:new Date(now+120_000).toISOString()},now+91_000)).toBeNull()
 expect(freshPrivatePoint(view,now-6000)).toBeNull()
 expect(freshPrivatePoint(null,now)).toBeNull()
 expect(privateMapUrl(point)).toContain('query=5.7%2C-0.03')
})

test('road estimate distinguishes minutes and stops displaying at privacy expiry',()=>{
 const now=Date.now(),estimate={distanceMeters:3475,durationSeconds:482,expiresAt:new Date(now+1000).toISOString()}
 expect(labelRoadEstimate(estimate,now)).toBe('3.5 km by road · about 9 min driving')
 expect(labelRoadEstimate(estimate,now+1000)).toBeNull()
 expect(labelRoadEstimate({...estimate,expiresAt:'invalid'},now)).toBeNull()
})
