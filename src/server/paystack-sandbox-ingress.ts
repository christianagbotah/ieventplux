import {verifyLegacySandboxSignature} from './platform-paystack-adapter'
import {verifyPaystackWebhook,parseSandboxChargeNotification} from './platform-paystack-webhook'
import {sandboxTransportKey} from './platform-paystack-transport'

const MAX_BYTES=256_000
type HeadersView={get(name:string):string|null}
export type SandboxWebhookConfig={enabled:boolean;modern:boolean;legacy:boolean}
function modernKeys(env:Record<string,string|undefined>){
 const kid=env.PAYSTACK_TEST_WEBHOOK_KEY_ID?.trim(),secret=env.PAYSTACK_TEST_WEBHOOK_SECRET?.trim()
 if(!kid||!/^whk_[A-Za-z0-9_-]{1,100}$/.test(kid)||!secret||!/^whsec_[A-Za-z0-9_-]{4,256}$/.test(secret))return {}
 return {[kid]:secret}
}
export function sandboxWebhookConfig(env:Record<string,string|undefined>):SandboxWebhookConfig{
 let testReady=false
 try{sandboxTransportKey(env);testReady=true}catch{/* No provider key or enablement. */}
 const modern=Object.keys(modernKeys(env)).length===1
 const legacy=env.IEVENTPLUX_PAYSTACK_TEST_LEGACY_WEBHOOK==='yes'
 return {enabled:testReady&&(modern||legacy),modern:testReady&&modern,legacy:testReady&&legacy}
}
export function authenticateSandboxWebhook(raw:Uint8Array,headers:HeadersView,env:Record<string,string|undefined>,now=Math.floor(Date.now()/1000)){
 const cfg=sandboxWebhookConfig(env)
 if(!cfg.enabled||raw.length>MAX_BYTES)return false
 const header=headers.get('paystack-signature')
 // A malformed modern header cannot downgrade to the legacy protocol.
 if(header!==null)return cfg.modern&&verifyPaystackWebhook(raw,header,modernKeys(env),now)
 return cfg.legacy&&verifyLegacySandboxSignature(raw,headers.get('x-paystack-signature')??'',sandboxTransportKey(env))
}
export async function readBoundedWebhook(req:Request){
 const length=req.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))throw new Error('Request too large.')
 if(!req.body)throw new Error('Request body required.')
 const reader=req.body.getReader(),chunks:Uint8Array[]=[]
 let size=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>MAX_BYTES){await reader.cancel();throw new Error('Request too large.')}
   chunks.push(value)
  }
 }finally{reader.releaseLock()}
 const raw=new Uint8Array(size)
 let offset=0
 for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length}
 return raw
}
export function classifySandboxWebhook(raw:Uint8Array){
 const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))
 if(body?.event!=='charge.success')return null
 const event=parseSandboxChargeNotification(raw)
 if(!event.reference.startsWith('TEST-'))return null
 return event
}
