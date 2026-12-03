import {expect,test} from 'bun:test'
import {mayAdmitViewer,simulatorBroadcastAllowed} from './stream-admission-policy'
test('capacity counts unique users, not sessions, and existing viewers can refresh',()=>{
 expect(mayAdmitViewer(['a','a'],'b',2)).toBe(true)
 expect(mayAdmitViewer(['a','b'],'c',2)).toBe(false)
 expect(mayAdmitViewer(['a','b'],'a',2)).toBe(true)
 expect(mayAdmitViewer(['a'],'b',1)).toBe(false)
 expect(mayAdmitViewer([],'b',0)).toBe(false)
 expect(mayAdmitViewer([],'b',NaN)).toBe(false)
})
test('real provider claims always exclude synthetic playback and studio mutations',()=>{
 expect(simulatorBroadcastAllowed('simulator',false)).toBe(true)
 expect(simulatorBroadcastAllowed('simulator',true)).toBe(false)
 expect(simulatorBroadcastAllowed('cloudflare-stream',false)).toBe(false)
 expect(simulatorBroadcastAllowed('cloudflare-stream',true)).toBe(false)
})
