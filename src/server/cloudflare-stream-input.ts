import {streamConfigValid} from './cloudflare-stream-readiness'
import {createHash} from 'node:crypto'
/** Internal transport only. No public route calls this module until durable
 * ownership, provider acceptance, signed playback and billing gates exist.
 * Caller must persist the exact claim before any provisioning request. */
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}
type Claim={broadcastId:string;operationId:string;accountId:string}
type BoundClaim=Claim&{inputId:string}
type InputEvidence={inputId:string;enabled:boolean;privateRecording:true;status:'CONNECTED'|'NOT_CONNECTED'|'UNKNOWN'}
type Outcome={ok:true;evidence:InputEvidence}|{ok:false;reason:'INVALID'|'UNCONFIRMED'|'DENIED'|'MISMATCH'}
const denied=(reason:'INVALID'|'UNCONFIRMED'|'DENIED'|'MISMATCH'):Outcome=>({ok:false,reason})
const uid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)
const identifier=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)
const record=(x:unknown):Record<string,unknown>|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null
function valid(c:Config,claim:Claim){
 return c.certificationEnabled===true&&streamConfigValid(c)&&uid(c.accountId)&&claim.accountId===c.accountId&&identifier(claim.broadcastId)&&identifier(claim.operationId)
}
export function inputClaimTag(claim:Claim){
 return createHash('sha256').update(JSON.stringify(['ieventplux-stream-input-v1',claim.accountId,claim.broadcastId,claim.operationId])).digest('hex')
}
const settings={mode:'automatic',requireSignedURLs:true,hideLiveViewerCount:true,timeoutSeconds:0}
async function call(c:Config,path:string,method:'GET'|'POST'|'PUT',fetcher:typeof fetch,payload?:unknown,key?:string){
 try{
  const response=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+c.accountId+'/stream/live_inputs'+path,{
   method,headers:{Authorization:'Bearer '+c.apiToken,Accept:'application/json',...(payload?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},
   ...(payload?{body:JSON.stringify(payload)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)
  })
  if(response.status===401||response.status===403)return {reason:'DENIED' as const}
  if(!response.ok)return {reason:'UNCONFIRMED' as const}
  const envelope=record(await response.json())
  if(!envelope||envelope.success!==true||!Array.isArray(envelope.errors)||envelope.errors.length)return {reason:'UNCONFIRMED' as const}
  const data=record(envelope.result)
  return data?{data}:{reason:'UNCONFIRMED' as const}
 }catch{return {reason:'UNCONFIRMED' as const}}
}
function inspect(data:Record<string,unknown>,claim:Claim,expectedId?:string,expectedEnabled?:boolean):Outcome{
 const meta=record(data.meta),recording=record(data.recording)
 if(!uid(data.uid)||(expectedId!==undefined&&data.uid!==expectedId)||meta?.ieventpluxClaim!==inputClaimTag(claim)||recording?.requireSignedURLs!==true||recording.mode!=='automatic'||typeof data.enabled!=='boolean'||(expectedEnabled!==undefined&&data.enabled!==expectedEnabled))return denied('MISMATCH')
 return {ok:true,evidence:{inputId:data.uid,enabled:data.enabled,privateRecording:true,status:data.status==='connected'||data.status==='reconnected'?'CONNECTED':data.status==='client_disconnect'?'NOT_CONNECTED':'UNKNOWN'}}
}
/** Creates a disabled private input; success requires a separate GET. Never
 * returns ingest secrets. Unknown results require reconciliation, not retry. */
export async function provisionDisabledInput(c:Config,claim:Claim,fetcher:typeof fetch=fetch):Promise<Outcome>{
 if(!valid(c,claim))return denied('INVALID')
 const tag=inputClaimTag(claim)
 const result=await call(c,'','POST',fetcher,{enabled:false,meta:{name:'iEventPlux managed input',ieventpluxClaim:tag},recording:settings},tag)
 if('reason'in result)return denied(result.reason!)
 const initial=inspect(result.data,claim,undefined,false)
 if(!initial.ok)return initial
 return observeBoundInput(c,{...claim,inputId:initial.evidence.inputId},fetcher,false)
}
/** Independent evidence; not proof that media is playable or recording ready. */
export async function observeBoundInput(c:Config,claim:BoundClaim,fetcher:typeof fetch=fetch,expectedEnabled?:boolean):Promise<Outcome>{
 if(!valid(c,claim)||!uid(claim.inputId))return denied('INVALID')
 const result=await call(c,'/'+claim.inputId,'GET',fetcher)
 return 'reason'in result?denied(result.reason!):inspect(result.data,claim,claim.inputId,expectedEnabled)
}
/** A stop operation refuses unrelated inputs and verifies disabled state
 * independently. It does not delete recordings or return raw provider data.
 * Starting/credential rotation deliberately await durable lifecycle integration. */
export async function disableBoundInput(c:Config,claim:BoundClaim,fetcher:typeof fetch=fetch):Promise<Outcome>{
 const before=await observeBoundInput(c,claim,fetcher)
 if(!before.ok||!before.evidence.enabled)return before
 const result=await call(c,'/'+claim.inputId,'PUT',fetcher,{enabled:false})
 if('reason'in result)return denied(result.reason!)
 const updated=inspect(result.data,claim,claim.inputId,false)
 if(!updated.ok)return updated
 return observeBoundInput(c,claim,fetcher,false)
}

/** Explicit organizer credential reveal, separate from all public projections.
 * This read does not enable the input, rotate keys, or mint playback tokens. */
export async function readDisabledIngestCredentials(c:Config,claim:BoundClaim,fetcher:typeof fetch=fetch){
 if(!valid(c,claim)||!uid(claim.inputId))return null
 const result=await call(c,'/'+claim.inputId,'GET',fetcher)
 if('reason'in result||!inspect(result.data,claim,claim.inputId,false).ok)return null
 const ingest=record(result.data.rtmps)
 if(ingest?.url!=='rtmps://live.cloudflare.com:443/live/'||typeof ingest.streamKey!=='string'||!/^[A-Za-z0-9_-]{24,256}$/.test(ingest.streamKey))return null
 return {ingestUrl:ingest.url,streamKey:ingest.streamKey}
}

/** One explicitly claimed private start. Never retry an uncertain enable.
 * The caller must durably record the shutdown deadline before invoking. */
export async function enableBoundPrivateInput(c:Config,claim:BoundClaim,mayWrite:()=>Promise<boolean>,fetcher:typeof fetch=fetch):Promise<Outcome>{
 // A new input may explicitly report null (the provider's documented
 // response). A missing, unfamiliar or reconnecting status does not prove
 // it is safe to enable, even if the enabled flag is false.
 if(!valid(c,claim)||!uid(claim.inputId))return denied('INVALID')
 const observation=await call(c,'/'+claim.inputId,'GET',fetcher)
 if('reason'in observation)return denied(observation.reason!)
 const before=inspect(observation.data,claim,claim.inputId,false)
 if(!before.ok)return before
 if((observation.data.status!==null&&observation.data.status!=='client_disconnect')||!await mayWrite())return denied('MISMATCH')
 const result=await call(c,'/'+claim.inputId,'PUT',fetcher,{enabled:true,recording:settings})
 if('reason'in result)return denied(result.reason!)
 const updated=inspect(result.data,claim,claim.inputId,true)
 if(!updated.ok)return updated
 return observeBoundInput(c,claim,fetcher,true)
}
