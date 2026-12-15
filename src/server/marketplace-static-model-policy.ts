import {prepareEmbeddedProductMesh} from './marketplace-embedded-textures'
import {decodeServerProductTexture} from './marketplace-texture-decoder'
import {decodeStaticViewerMesh} from '../portal/lib/static-product-viewer'

export const MAX_SAVED_MODEL_BYTES=2*1024*1024
export const MAX_SAVED_MODELS_PER_OWNER=8
export class ModelPolicyError extends Error {}
const invalid=(msg:string):never=>{throw new ModelPolicyError(msg)}
export function parseModelRevision(value:unknown,allowNone=false):string{
 if(allowNone&&value==='none')return 'none'
 if(typeof value!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/).test(value))return invalid('Refresh the model before changing it.')
 return value
}
export function parseProductRevision(value:unknown):Date{
 if(typeof value!=='string'||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)return invalid('Refresh the product before changing its model.')
 return new Date(value)
}
export type ModelOrigin='SELLER_SUPPLIED'|'AI_ASSISTED'|'UNDECLARED'
export function parseModelOrigin(value:unknown):ModelOrigin{
 if(value===null||value===undefined)return 'UNDECLARED'
 if(value==='SELLER_SUPPLIED'||value==='AI_ASSISTED')return value
 return invalid('Choose the model origin.')
}
export function requireApproximationReview(origin:ModelOrigin|string,published:boolean,reviewed:boolean){
 if(published&&origin==='AI_ASSISTED'&&!reviewed)return invalid('Review the AI approximation against actual product photographs before publishing.')
}
export function parseModelPublication(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid('Model publication details required.')
 const x=raw as Record<string,unknown>
 if(Object.keys(x).some(k=>!['expectedUserId','expectedProductRevision','expectedModelRevision','published','reviewedApproximation'].includes(k))||
 typeof x.expectedUserId!=='string'||!x.expectedUserId||typeof x.published!=='boolean'||(x.reviewedApproximation!==undefined&&typeof x.reviewedApproximation!=='boolean'))return invalid('Invalid model publication details.')
 return {expectedUserId:x.expectedUserId,expectedProductRevision:parseProductRevision(x.expectedProductRevision),expectedModelRevision:parseModelRevision(x.expectedModelRevision),published:x.published,reviewedApproximation:x.reviewedApproximation===true}
}
export async function prepareSavedProductModel(bytes:Uint8Array):Promise<Uint8Array>{
 if(bytes.length<28||bytes.length>MAX_SAVED_MODEL_BYTES)return invalid('Choose a GLB model no larger than 2 MB.')
 try{
  const packet=await prepareEmbeddedProductMesh(bytes,decodeServerProductTexture)
  decodeStaticViewerMesh(packet)
  const encoded=new TextEncoder().encode(JSON.stringify(packet))
  if(encoded.length>MAX_SAVED_MODEL_BYTES)return invalid('Model is too detailed for the saved preview. Simplify it and try again.')
  return encoded
 }catch(e){
  if(e instanceof ModelPolicyError)throw e
  return invalid('Use a self-contained static GLB with up to 50,000 triangles and supported embedded PNG textures.')
 }
}
/** Bound the actual stream, even with a missing or inaccurate Content-Length. */
export async function readBoundedModelBody(body:ReadableStream<Uint8Array>|null,length:string|null){
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_SAVED_MODEL_BYTES))return invalid('Choose a GLB model no larger than 2 MB.')
 if(!body)return invalid('A GLB model is required.')
 const reader=body.getReader(),result=new Uint8Array(length===null?MAX_SAVED_MODEL_BYTES:Number(length))
 let total=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if(!value?.length)continue
   if(total+value.length>result.length){await reader.cancel().catch(()=>{});return invalid('Model exceeds the permitted request size.')}
   result.set(value,total);total+=value.length
  }
 }finally{reader.releaseLock()}
 if(total<28||(length!==null&&Number(length)!==total))return invalid('Incomplete GLB model.')
 return result.slice(0,total)
}

export const MAX_PUBLICATION_BYTES=4096
/** Small JSON mutation requests must be bounded before parsing, including
 * chunked requests. Preserve the separate GLB upload limit. */
export async function readBoundedPublication(body:ReadableStream<Uint8Array>|null,length:string|null){
 const max=MAX_PUBLICATION_BYTES
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max||Number(length)===0))return invalid('Invalid publication request size.')
 if(!body)return invalid('Publication details required.')
 const reader=body.getReader(),bytes=new Uint8Array(length===null?max:Number(length))
 let used=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if(!value?.length)continue
   if(used+value.length>bytes.length){void reader.cancel().catch(()=>{});return invalid('Publication request exceeds the permitted size.')}
   bytes.set(value,used);used+=value.length
  }
 }finally{reader.releaseLock()}
 if(!used||(length!==null&&used!==Number(length)))return invalid('Incomplete publication request.')
 let raw:unknown
 try{raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,used)))}catch{return invalid('Invalid publication JSON.')}
 return parseModelPublication(raw)
}
