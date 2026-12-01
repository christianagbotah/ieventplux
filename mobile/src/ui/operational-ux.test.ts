import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('messages keep safety settings, call availability and sending controls',()=>{
 const web=read('../../../src/portal/views/DirectMessages.tsx'),native=read('../screens/DirectMessagesScreen.tsx')
 expect(web).toContain('<details key={c.id}')
 expect(web).toContain("setSafetyTarget('block')")
 expect(web).toContain('Share chat activity')
 expect(web).toContain('inboxReadPath(userId')
 expect(native).toContain('inboxRefreshPage')
 expect(native).toContain("maxWidth:'88%'")
 expect(read('../components/DirectCallControls.tsx')).toContain('media connection unavailable.')
})
test('editor retains confirmation and adaptive dates',()=>{
 const s=read('../screens/EventEditorScreen.tsx')
 expect(s).toContain('stackDates=width<360||fontScale>1.25')
 expect(s.match(/stackDates&&styles.stackedColumns/g)?.length).toBe(2)
 expect(s).toContain('onPress={confirmSave}')
 expect(s).toContain('minHeight:44')
})
test('transport and vacancies preserve consent and pilot limitations',()=>{
 for(const name of ['TransportCharterPlannerScreen','TransportDriverRosterScreen']){
  const s=read('../screens/'+name+'.tsx')
  expect(s).toContain('content:{padding:12')
  expect(s).toContain('minHeight:44')
 }
 expect(read('../screens/TransportCharterPlannerScreen.tsx')).toContain('No reservation or payment.')
 expect(read('../screens/TransportDriverRosterScreen.tsx')).toContain('explicit driver consent')
 expect(read('../screens/JobStudioScreen.tsx')).toContain('Never charge applicants.')
})
test('admin filters clear and describe only loaded matches; auth form remains accessible',()=>{
 const admin=read('../../../src/portal/views/AdminConsole.tsx'),auth=read('../../../src/portal/views/AuthView.tsx')
 expect(admin).toContain('matching events on this page')
 expect(admin).toContain("setQuery('');setStatus('ALL')")
 expect(auth).toContain('aria-describedby={formError')
 expect(auth).toContain('ievx-surface min-w-0 p-3')
 expect(read('../screens/BroadcastScreen.tsx')).toContain('This mobile viewer does not render live HLS video yet.')
})
