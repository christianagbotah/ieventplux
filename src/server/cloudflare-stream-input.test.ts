import {expect,test} from 'bun:test'
import {inputClaimTag,provisionDisabledInput,observeBoundInput,disableBoundInput,readDisabledIngestCredentials,enableBoundPrivateInput} from './cloudflare-stream-input'
const config={accountId:'a'.repeat(32),apiToken:'synthetic_mock_token_only',certificationEnabled:true}
const claim={accountId:config.accountId,broadcastId:'fixture-broadcast',operationId:'fixture-operation'}
const bound={...claim,inputId:'b'.repeat(32)}
const input=(enabled=false,patch:Record<string,unknown>={})=>({uid:bound.inputId,enabled,meta:{ieventpluxClaim:inputClaimTag(claim)},recording:{mode:'automatic',requireSignedURLs:true},status:'client_disconnect',rtmps:{streamKey:'synthetic-secret-ingest'},...patch})
const envelope=(data:unknown)=>Response.json({success:true,errors:[],result:data})
const fake=(cb:(url:string,init:RequestInit)=>Response)=>((url:string,init:RequestInit)=>Promise.resolve(cb(url,init))) as unknown as typeof fetch
const base='https://api.cloudflare.com/client/v4/accounts/'+config.accountId+'/stream/live_inputs'
test('disabled certification, invalid identity or foreign account never calls provider',async()=>{
 let calls=0;const f=fake(()=>{calls++;throw Error('Unexpected')})
 for(const c of [{...config,certificationEnabled:false},{...config,accountId:'../escape'},{...config,apiToken:''}])expect((await provisionDisabledInput(c,claim,f)).ok).toBe(false)
 expect((await observeBoundInput(config,{...bound,accountId:'c'.repeat(32)},f)).ok).toBe(false)
 expect((await disableBoundInput(config,{...bound,inputId:'../escape'},f)).ok).toBe(false)
 expect(calls).toBe(0)
})
test('provision disabled private input with bounded idempotency key and independent verification',async()=>{
 let calls=0
 const result=await provisionDisabledInput(config,claim,fake((url,init)=>{
  expect(init.redirect).toBe('error');expect(init.cache).toBe('no-store')
  expect((init.headers as Record<string,string>).Authorization).toBe('Bearer '+config.apiToken)
  if(++calls===1){
   expect(url).toBe(base);expect(init.method).toBe('POST');expect((init.headers as Record<string,string>)['Idempotency-Key']).toBe(inputClaimTag(claim))
   expect(JSON.parse(init.body as string)).toMatchObject({enabled:false,meta:{ieventpluxClaim:inputClaimTag(claim)},recording:{mode:'automatic',requireSignedURLs:true}})
  }else{expect(url).toBe(base+'/'+bound.inputId);expect(init.method).toBe('GET')}
  return envelope(input())
 }))
 expect(calls).toBe(2);expect(result).toEqual({ok:true,evidence:{inputId:bound.inputId,enabled:false,privateRecording:true,status:'NOT_CONNECTED'}})
 expect(JSON.stringify(result)).not.toContain('synthetic-secret')
 expect(inputClaimTag({...claim,operationId:'different'})).not.toBe(inputClaimTag(claim))
})
test('ambiguous writes are never retried or reported as successful',async()=>{
 for(const response of [()=>new Response('',{status:503}),()=>{throw Error('secret')},()=>envelope(input(true)),()=>envelope(input(false,{recording:{mode:'automatic',requireSignedURLs:false}}))]){
  let calls=0;const result=await provisionDisabledInput(config,claim,fake(()=>{calls++;return response()}))
  expect(result.ok).toBe(false);expect(calls).toBe(1);expect(JSON.stringify(result)).not.toContain('secret')
 }
 let calls=0;expect((await provisionDisabledInput(config,claim,fake(()=>envelope(++calls===1?input():input(false,{uid:'c'.repeat(32)}))))).ok).toBe(false)
 expect(calls).toBe(2)
})
test('disable requires exact account/claim/input and verifies post-state, never deletes',async()=>{
 let calls=0
 const f=fake((url,init)=>{expect(url).toBe(base+'/'+bound.inputId);calls++;expect(init.method).toBe(calls===2?'PUT':'GET');if(calls===2)expect(JSON.parse(init.body as string)).toEqual({enabled:false});return envelope(input(calls===1))})
 expect(await disableBoundInput(config,bound,f)).toMatchObject({ok:true,evidence:{enabled:false}});expect(calls).toBe(3)
 for(const patch of [{meta:{ieventpluxClaim:'foreign'}},{uid:'c'.repeat(32)},{recording:{mode:'off',requireSignedURLs:true}}]){
  calls=0;expect((await disableBoundInput(config,bound,fake(()=>{calls++;return envelope(input(true,patch))}))).ok).toBe(false);expect(calls).toBe(1)
 }
 calls=0;expect((await disableBoundInput(config,bound,fake(()=>envelope(input(++calls!==2))))).ok).toBe(false);expect(calls).toBe(3)
})

test('ingest reveal only for exact disabled private input and fixed RTMPS origin',async()=>{
 const rtmps={url:'rtmps://live.cloudflare.com:443/live/',streamKey:'fixture-key-not-a-real-secret-0123456789'}
 expect(await readDisabledIngestCredentials(config,bound,fake(()=>envelope(input(false,{rtmps}))))).toEqual({ingestUrl:rtmps.url,streamKey:rtmps.streamKey})
 for(const row of [input(true,{rtmps}),input(false,{rtmps:{...rtmps,url:'rtmps://evil.invalid/live/'}}),input(false,{rtmps:{...rtmps,streamKey:'bad'}}),input(false,{meta:{ieventpluxClaim:'foreign'},rtmps})])expect(await readDisabledIngestCredentials(config,bound,fake(()=>envelope(row)))).toBeNull()
})

test('provider status follows documented connection values; ambiguous states never prove shutdown',async()=>{
 for(const status of ['connected','reconnected'])expect(await observeBoundInput(config,bound,fake(()=>envelope(input(false,{status}))))).toMatchObject({ok:true,evidence:{status:'CONNECTED'}})
 expect(await observeBoundInput(config,bound,fake(()=>envelope(input(false,{status:'client_disconnect'}))))).toMatchObject({ok:true,evidence:{status:'NOT_CONNECTED'}})
 for(const status of [null,'disconnected','reconnecting','new_configuration_accepted','ttl_exceeded','failed_to_connect','failed_to_reconnect',undefined])expect(await observeBoundInput(config,bound,fake(()=>envelope(input(false,{status}))))).toMatchObject({ok:true,evidence:{status:'UNKNOWN'}})
})

test('private enable independently checks identity and a fresh write fence before one PUT',async()=>{
 let calls=0
 const f=fake((url,init)=>{expect(url).toBe(base+'/'+bound.inputId);calls++;expect(init.method).toBe(calls===2?'PUT':'GET');if(calls===2)expect(JSON.parse(init.body as string)).toMatchObject({enabled:true,recording:{mode:'automatic',requireSignedURLs:true}});return envelope(input(calls>1))})
 expect(await enableBoundPrivateInput(config,bound,async()=>true,f)).toMatchObject({ok:true,evidence:{enabled:true}})
 expect(calls).toBe(3)
 calls=0;expect((await enableBoundPrivateInput(config,bound,async()=>false,f)).ok).toBe(false);expect(calls).toBe(1)
 calls=0;expect((await enableBoundPrivateInput(config,bound,async()=>true,fake(()=>{calls++;return envelope(input(false,{meta:{ieventpluxClaim:'other'}}))}))).ok).toBe(false);expect(calls).toBe(1)
 calls=0;expect((await enableBoundPrivateInput(config,bound,async()=>true,fake(()=>++calls===1?envelope(input()):new Response('',{status:503})))).ok).toBe(false);expect(calls).toBe(2)
})


test('private enable denies reconnecting, missing and ambiguous provider connection states without a PUT',async()=>{
 for(const status of ['connected','reconnected','reconnecting','disconnected','new_configuration_accepted','ttl_exceeded','failed_to_connect','failed_to_reconnect','unexpected',undefined,123]){
  let calls=0,fences=0
  const result=await enableBoundPrivateInput(config,bound,async()=>{fences++;return true},fake(()=>{calls++;return envelope(input(false,{status}))}))
  expect(result.ok).toBe(false);expect(calls).toBe(1);expect(fences).toBe(0)
 }
})
test('private enable permits explicit null status from a newly created disabled provider input',async()=>{
 let calls=0
 const result=await enableBoundPrivateInput(config,bound,async()=>true,fake((url,init)=>{
  expect(url).toBe(base+'/'+bound.inputId);calls++;expect(init.method).toBe(calls===2?'PUT':'GET');return envelope(input(calls>1,{status:null}))
 }))
 expect(result.ok).toBe(true);expect(calls).toBe(3)
})
