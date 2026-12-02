import {expect,test} from 'bun:test'
import {probeStreamReadiness,streamConfigValid} from './cloudflare-stream-readiness'
const config={accountId:'a'.repeat(32),apiToken:'synthetic_mock_token_only'}
const fake=(callback:(url:string,init:RequestInit)=>Response)=>((url:string,init:RequestInit)=>Promise.resolve(callback(url,init))) as typeof fetch
test('missing or malformed configuration never makes provider requests',async()=>{
 const never=fake(()=>{throw new Error('Unexpected fetch')})
 for(const patch of [{accountId:'../zone'},{apiToken:''},{apiToken:'invalid token'}]){
  expect(streamConfigValid({...config,...patch})).toBe(false)
  expect(await probeStreamReadiness({...config,...patch},never)).toMatchObject({configured:false,readAccess:'NOT_CONFIGURED',lifecycle:'DISABLED'})
 }
})
test('read-only capability is not write or streaming permission',async()=>{
 const result=await probeStreamReadiness(config,fake((url,init)=>{
  expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/'+config.accountId+'/stream/live_inputs')
  expect(init.method).toBe('GET');expect(init.redirect).toBe('error');expect(init.body).toBeUndefined()
  return Response.json({success:true,errors:[],result:{liveInputs:[{uid:'b'.repeat(32),meta:{name:'not returned'}}]}})
 }))
 expect(result).toEqual({configured:true,readAccess:'VERIFIED',writeAccess:'NOT_VERIFIED',lifecycle:'DISABLED'})
 expect(JSON.stringify(result)).not.toContain('not returned')
})
test('provider denial, invalid envelopes and network errors fail closed',async()=>{
 for(const code of [401,403])expect((await probeStreamReadiness(config,fake(()=>new Response('',{status:code})))).readAccess).toBe('DENIED')
 for(const body of [{success:false,errors:[],result:{liveInputs:[]}},{success:true,errors:[{code:1}],result:{liveInputs:[]}},{success:true,errors:[],result:[]},{success:true,errors:[],result:{liveInputs:[{uid:'bad'}]}}])expect((await probeStreamReadiness(config,fake(()=>Response.json(body)))).readAccess).toBe('UNVERIFIED')
 expect((await probeStreamReadiness(config,fake(()=>{throw new Error('provider error')}))).readAccess).toBe('UNVERIFIED')
})
