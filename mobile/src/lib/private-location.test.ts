import {test,expect} from 'bun:test'
import {freshPrivatePoint,privateMapUrl} from './private-location'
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
