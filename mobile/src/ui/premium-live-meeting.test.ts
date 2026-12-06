import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('live directory retains truthful status and real navigation on both platforms',()=>{
 const native=read('../screens/LiveHubScreen.tsx'),web=read('../../../src/portal/views/LiveNow.tsx')
 for(const source of [native,web]){
  for(const value of ['broadcastDirectoryStatus','summary.count===null','summary.onAir','broadcastAccessLabel','Group meetings','Host or join a voice or video room.'])expect(source).toContain(value)
 }
 expect(native).toContain("navigation.navigate('PersonalMeetings')")
 expect(web).toContain("navigate('/personal-meetings')")
})
test('meeting workspaces use consistent premium surfaces without changing native geometry or clipping controls',()=>{
 const native=read('../screens/NativeMeetingRoom.tsx'),css=read('../../../src/portal/views/meeting-workspace.css')
 for(const color of ['#0b151b','#13242b','#30484e']){expect(native).toContain(color);expect(css).toContain(color)}
 expect(native).toContain('meetingTileWidth(roomWidth||width)')
 expect(native).toContain('maxHeight:170')
 expect(native).toContain('minHeight:48')
 expect(css).toContain('min-height:44px')
 expect(css).toContain('overflow:visible')
 expect(css).toContain('object-fit:contain')
})
