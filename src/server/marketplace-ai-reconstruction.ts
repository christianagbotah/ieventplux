import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {ModelPolicyError,MAX_SAVED_MODEL_BYTES,parseModelRevision,parseProductRevision} from './marketplace-static-model-policy'

const fail=(message:string):never=>{throw new ModelPolicyError(message)}
const MAX_REQUEST=4*1024*1024
const MAX_IMAGE=1024*1024
const MAX_RESPONSE=256*1024
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)
export type ReconstructionApproval={id:string;ownerId:string;productId:string;productRevision:string;modelRevision:string;expiresAt:string}
export function parseReconstructionApproval(raw:string|undefined,now=Date.now()):ReconstructionApproval|null{
 try{
  const v=JSON.parse(raw??'null')
  if(!v||!identifier(v.id)||!identifier(v.ownerId)||!identifier(v.productId)||typeof v.expiresAt!=='string')return null
  const expires=Date.parse(v.expiresAt)
  if(!Number.isFinite(expires)||expires<=now||expires-now>24*3600_000)return null
  parseProductRevision(v.productRevision);parseModelRevision(v.modelRevision,true)
  return {id:v.id,ownerId:v.ownerId,productId:v.productId,productRevision:v.productRevision,modelRevision:v.modelRevision,expiresAt:v.expiresAt}
 }catch{return null}
}
export function reconstructionApproval(ownerId:string,productId:string){
 if(process.env.MARKETPLACE_AI_MESHY_ENABLED!=='true'||!process.env.MARKETPLACE_AI_MESHY_API_KEY)return null
 const a=parseReconstructionApproval(process.env.MARKETPLACE_AI_MESHY_APPROVAL)
 return a&&a.ownerId===ownerId&&a.productId===productId?a:null
}
export const reconstructionAuditId=(approvalId:string,kind:'reservation'|'receipt'|'imported')=>'model-ai-'+kind+'-'+createHash('sha256').update(approvalId).digest('hex')
export async function boundedBytes(body:ReadableStream<Uint8Array>|null,length:string|null,max:number){
 if(!body||(length!==null&&(!/^\d+$/.test(length)||Number(length)>max)))return fail('Request exceeds the supported size.')
 const reader=body.getReader(),out=new Uint8Array(max)
 let used=0
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(!value?.length)continue
   if(used+value.length>max){void reader.cancel().catch(()=>{});return fail('Request exceeds the supported size.')}
   out.set(value,used);used+=value.length
  }
 }finally{reader.releaseLock()}
 if(!used||(length!==null&&used!==Number(length)))return fail('Incomplete request.')
 return out.slice(0,used)
}
export async function readReconstructionImages(body:ReadableStream<Uint8Array>|null,length:string|null){
 const bytes=await boundedBytes(body,length,MAX_REQUEST)
 let v:unknown
 try{v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{return fail('Invalid reconstruction request.')}
 if(!v||typeof v!=='object'||Array.isArray(v))return fail('Choose product photos and consent.')
 const x=v as Record<string,unknown>
 if(x.consent!==true||Object.keys(x).some(k=>!['consent','images'].includes(k))||!Array.isArray(x.images)||x.images.length<1||x.images.length>4)return fail('Choose one to four authorized product photos and explicitly consent.')
 const photos:string[]=[],hashes:string[]=[]
 for(const image of x.images){
  if(typeof image!=='string'||image.length>Math.ceil(MAX_IMAGE*4/3)+64)return fail('Each photo must be no larger than 1 MiB.')
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image)
  if(!match||match[2].length%4!==0)return fail('Use JPEG, PNG or WebP product photos.')
  const input=Buffer.from(match[2],'base64')
  if(input.length>MAX_IMAGE||input.toString('base64')!==match[2])return fail('Invalid image encoding.')
  let clean:Buffer
  try{
   const decoder=sharp(input,{limitInputPixels:4_000_000,failOn:'error'})
   const m=await decoder.metadata()
   if(m.format!==match[1]||!m.width||!m.height||m.width<32||m.height<32||(m.pages??1)!==1)return fail('Unsupported or animated product photo.')
   const normalized=await decoder.rotate().resize({width:768,height:768,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:85}).toBuffer({resolveWithObject:true})
   if(normalized.info.width<32||normalized.info.height<32)return fail('Photo is too narrow after resizing. Choose a closer product view.')
   clean=normalized.data
  }catch{return fail('Invalid or oversized product photo.')}
  photos.push('data:image/jpeg;base64,'+clean.toString('base64'))
  hashes.push(createHash('sha256').update(clean).digest('hex'))
 }
 return {photos,hashes}
}
export const providerTaskId=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)?v:fail('Invalid provider task identifier.')
export function providerModelUrl(raw:unknown):string{
 if(typeof raw!=='string'||raw.length>4096)return fail('Provider model unavailable.')
 let url:URL
 try{url=new URL(raw)}catch{return fail('Invalid provider model URL.')}
 if(url.protocol!=='https:'||url.hostname!=='assets.meshy.ai'||url.port||url.username||url.password||url.hash||!url.pathname.endsWith('.glb'))return fail('Unapproved provider model URL.')
 return url.href
}
export function createReconstructionProvider(apiKey:string,request:typeof fetch=fetch){
 async function call(path:string,body?:unknown){
  let res:Response
  try{res=await request('https://api.meshy.ai/openapi/v2/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+apiKey,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20_000)})}
  catch{return fail('Provider request could not be confirmed. Do not retry a generation automatically.')}
  if(!res.ok)return fail('Reconstruction provider did not confirm the request.')
  const data=await boundedBytes(res.body,res.headers.get('content-length'),MAX_RESPONSE)
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))}catch{return fail('Provider response could not be confirmed.')}
 }
 return {
  async start(photos:string[]){
   // Initial pilot deliberately requests low-poly, untextured geometry.
   // Provider output is untrusted and still must pass the strict GLB gate.
   const response=await call('multi-image-to-3d',{image_urls:photos,ai_model:'meshy-7.5',should_texture:false,should_remesh:true,topology:'triangle',target_polycount:600,target_formats:['glb'],image_enhancement:false,auto_size:false,moderation:true})
   return providerTaskId(response?.id)
  },
  async status(taskId:string){
   const data=await call('tasks/'+encodeURIComponent(providerTaskId(taskId)))
   if(data?.id!==taskId||data.type!=='multi-image-to-3d'||!['PENDING','IN_PROGRESS','SUCCEEDED','FAILED','CANCELED'].includes(data.status))return fail('Provider task status could not be verified.')
   const status=data.status as 'PENDING'|'IN_PROGRESS'|'SUCCEEDED'|'FAILED'|'CANCELED'
   return {status,modelUrl:status==='SUCCEEDED'?providerModelUrl(data.output?.model_urls?.glb):null}
  },
  async model(url:string){
   // No API token goes to the asset host; no redirects or arbitrary hosts.
   let response:Response
   try{response=await request(providerModelUrl(url),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20_000)})}catch{return fail('Provider model download unavailable.')}
   if(!response.ok)return fail('Provider model download unavailable.')
   return boundedBytes(response.body,response.headers.get('content-length'),MAX_SAVED_MODEL_BYTES)
  },
 }
}
