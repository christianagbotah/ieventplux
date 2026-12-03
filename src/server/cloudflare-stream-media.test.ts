import {expect,test} from 'bun:test'
import {observePrivateRecording,mintPrivatePlayback} from './cloudflare-stream-media'
const c={accountId:'a'.repeat(32),apiToken:'synthetic_mock_token_only',certificationEnabled:true},input='b'.repeat(32),video='c'.repeat(32)
const now=new Date('2026-12-03T00:00:00Z'),expires=new Date(now.getTime()+90000)
const exp=Math.floor(expires.getTime()/1000)
const fake=(cb:(url:string,init:RequestInit)=>Response)=>((url:string,init:RequestInit)=>Promise.resolve(cb(url,init))) as unknown as typeof fetch
const envelope=(result:unknown)=>Response.json({success:true,errors:[],result})
test('recording requires exact input association, private access and ready provider status',async()=>{
 const row={uid:video,liveInput:input,requireSignedURLs:true,readyToStream:true,status:{state:'ready'},duration:90,playback:{hls:'never returned'}}
 expect(await observePrivateRecording(c,input,video,fake((url,init)=>{expect(url.endsWith('/stream/'+video)).toBe(true);expect(init.method).toBe('GET');return envelope(row)}))).toEqual({recordingId:video,durationSeconds:90})
 for(const patch of [{liveInput:'d'.repeat(32)},{uid:input},{requireSignedURLs:false},{readyToStream:false},{status:{state:'processing'}},{duration:0}])expect(await observePrivateRecording(c,input,video,fake(()=>envelope({...row,...patch})))).toBeNull()
})
test('provider token is bound to requested media and expiry; no unsigned fallback',async()=>{
 const token=(payload:unknown)=>'e30.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.signature'
 const good=token({sub:video,exp})
 expect(await mintPrivatePlayback(c,video,expires,now,fake((url,init)=>{expect(url.endsWith('/stream/'+video+'/token')).toBe(true);expect(init.redirect).toBe('error');expect(JSON.parse(init.body as string)).toEqual({exp,downloadable:false});return envelope({token:good})}))).toEqual({token:good,expiresAt:expires.toISOString()})
 for(const t of [token({sub:input,exp}),token({sub:video,exp:exp+1}),token({sub:video,exp:0}),'unsigned'])expect(await mintPrivatePlayback(c,video,expires,now,fake(()=>envelope({token:t})))).toBeNull()
 expect(await mintPrivatePlayback(c,video,new Date(now.getTime()+121000),now,fake(()=>{throw Error('no fetch')}))).toBeNull()
})
