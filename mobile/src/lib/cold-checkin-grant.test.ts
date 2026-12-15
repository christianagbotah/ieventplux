import {expect,test} from 'bun:test'
import {createColdCaptureAccess,validColdCaptureGrant,type GrantStorage} from './cold-checkin-grant'
const auth=()=>({userId:'staff-a',eventId:'event-a',deviceSessionId:'scanner-a',issuedAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+3600_000).toISOString()})
function fixture(){
 let marker:string|null=null,protectedValue:string|null=null,denied=false
 const store:GrantStorage={
  readMarker:async()=>marker,writeMarker:async v=>{marker=v},
  readProtected:async()=>{if(denied)throw Error('Biometrics cancelled');return protectedValue},
  writeProtected:async v=>{if(denied)throw Error('Biometrics cancelled');protectedValue=v},
  deleteProtected:async()=>{protectedValue=null},nonce:async()=>'synthetic-nonce',
 }
 return {store,access:createColdCaptureAccess(store),deny:()=>{denied=true},setMarker:(v:string)=>{marker=v}}
}
test('cold restart opens only a prepared current grant, not an account session',async()=>{
 const f=fixture()
 await expect(f.access.open(()=>true)).rejects.toThrow()
 await f.access.arm(auth(),()=>true)
 await expect(f.access.open(()=>false)).rejects.toThrow()
 const grant=await f.access.open(()=>true)
 expect(grant.eventId).toBe('event-a');expect(grant.deviceSessionId).toBe('scanner-a')
 expect(f.access.active(grant)).toBe(true)
 expect(f.access.active({...grant})).toBe(false)
 await f.access.confirm(grant)
 f.access.lock()
 await expect(f.access.confirm(grant)).rejects.toThrow()
})
test('biometric denial, sign-out and account changes block offline restart access',async()=>{
 const f=fixture()
 await f.access.arm(auth(),()=>true)
 await f.access.retainOnly('staff-b')
 await expect(f.access.open(()=>true)).rejects.toThrow()
 await f.access.arm(auth(),()=>true)
 const g=await f.access.open(()=>true)
 await f.access.disarm()
 expect(f.access.active(g)).toBe(false)
 await expect(f.access.open(()=>true)).rejects.toThrow()
 await f.access.arm(auth(),()=>true)
 f.deny()
 await expect(f.access.open(()=>true)).rejects.toThrow()
})
test('tampered marker and expired or future grant cannot unlock',async()=>{
 const f=fixture()
 await f.access.arm(auth(),()=>true)
 f.setMarker(JSON.stringify(['staff-b','synthetic-nonce']))
 await expect(f.access.open(()=>true)).rejects.toThrow()
 expect(validColdCaptureGrant({...auth(),nonce:'nonce',expiresAt:new Date(Date.now()-1).toISOString()})).toBe(false)
 expect(validColdCaptureGrant({...auth(),nonce:'nonce',issuedAt:new Date(Date.now()+3600_000).toISOString(),expiresAt:new Date(Date.now()+7200_000).toISOString()})).toBe(false)
})
test('locking while protected read is in flight prevents late unlock',async()=>{
 const f=fixture()
 await f.access.arm(auth(),()=>true)
 const read=f.store.readProtected
 let resume:()=>void=()=>{},started:()=>void=()=>{}
 const entered=new Promise<void>(resolve=>{started=resolve})
 const gate=new Promise<void>(resolve=>{resume=resolve})
 f.store.readProtected=async()=>{started();await gate;return read()}
 const opening=f.access.open(()=>true)
 await entered
 f.access.lock();resume()
 await expect(opening).rejects.toThrow()
})
test('failed enrollment cannot leave a usable old permit',async()=>{
 const f=fixture()
 await f.access.arm(auth(),()=>true)
 f.deny()
 await expect(f.access.arm(auth(),()=>true)).rejects.toThrow()
 await expect(f.access.open(()=>true)).rejects.toThrow()
})
