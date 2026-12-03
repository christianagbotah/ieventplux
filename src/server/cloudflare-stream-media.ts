import {streamConfigValid} from './cloudflare-stream-readiness'
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}
const uid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)
const obj=(x:unknown):Record<string,unknown>|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null
function valid(c:Config){return c.certificationEnabled===true&&streamConfigValid(c)&&uid(c.accountId)}
async function request(c:Config,path:string,fetcher:typeof fetch,body?:unknown):Promise<unknown>{
 if(!valid(c))return null
 try{
  const r=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+c.accountId+'/stream/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+c.apiToken,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
  if(!r.ok)return null
  const d=obj(await r.json())
  return d?.success===true&&Array.isArray(d.errors)&&d.errors.length===0?d.result:null
 }catch{return null}
}
/** Caller must first independently verify a bound, disabled input. Multiple
 * recordings require explicit selection, never silently choose the latest. */
export async function observePrivateRecording(c:Config,inputId:string,recordingId:string,fetcher:typeof fetch=fetch){
 if(!uid(inputId)||!uid(recordingId))return null
 const data=obj(await request(c,recordingId,fetcher))
 if(!data||data.uid!==recordingId||data.liveInput!==inputId||data.requireSignedURLs!==true||data.readyToStream!==true||obj(data.status)?.state!=='ready'||typeof data.duration!=='number'||!Number.isFinite(data.duration)||data.duration<=0)return null
 return {recordingId,durationSeconds:data.duration}
}
/** Internal token mint. Caller must revalidate entitlement and reserve usage
 * before calling. Short expiry bounds (but cannot eliminate) revocation delay. */
export async function mintPrivatePlayback(c:Config,videoId:string,expiresAt:Date,now:Date,fetcher:typeof fetch=fetch){
 const exp=Math.floor(expiresAt.getTime()/1000),current=Math.floor(now.getTime()/1000)
 if(!uid(videoId)||!Number.isSafeInteger(exp)||!Number.isSafeInteger(current)||exp<=current||exp-current>120)return null
 const data=obj(await request(c,videoId+'/token',fetcher,{exp,downloadable:false}))
 if(typeof data?.token!=='string'||data.token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(data.token))return null
 try{
  const payload=obj(JSON.parse(Buffer.from(data.token.split('.')[1],'base64url').toString('utf8')))
  if(!payload||payload.sub!==videoId||typeof payload.exp!=='number'||!Number.isSafeInteger(payload.exp)||payload.exp<=current||payload.exp>exp)return null
  return {token:data.token,expiresAt:new Date(payload.exp*1000).toISOString()}
 }catch{return null}
}
