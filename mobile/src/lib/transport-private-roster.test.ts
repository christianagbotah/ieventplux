import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('driver roster clients keep consent and account-specific actions at the operation boundary',()=>{
 for(const s of [read('../screens/TransportDriverRosterScreen.tsx'),read('../../../src/portal/views/TransportDriverRoster.tsx')]){
  expect(s).toContain('key={user.id}')
  expect(s).toContain('lock.current||!consent||!')
  expect(s).toContain("r.item.state!=='ACCEPTED'")
  expect(s).toContain("r.state!=='ENDED'")
  expect(s).toContain('confirm!==id')
 }
 const api=read('../api/client.ts')
 expect(api).toContain("'/transport-driver-assignments?expectedUserId='+encodeURIComponent(owner)")
 for(const p of ['route.ts','[id]/route.ts']){
  const s=read('../../../src/app/api/v1/transport-driver-assignments/'+p)
  expect(s).toContain("expected!==null&&expected!==user.id")
  expect(s).toContain("'Cache-Control':'private, no-store'")
 }
})
