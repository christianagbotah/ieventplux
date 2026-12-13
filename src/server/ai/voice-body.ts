import {MAX_VOICE_MULTIPART_BYTES,validVoiceContentLength} from '../../portal/lib/concierge-voice-policy'

/** Enforce the real byte limit even for chunked requests or incorrect
 * Content-Length. Buffer only bounded data before invoking multipart parsing. */
export async function readBoundedBytes(stream:ReadableStream<Uint8Array>|null,max:number):Promise<ArrayBuffer>{
 if(!stream||!Number.isSafeInteger(max)||max<=0)throw Error('Invalid body.')
 const reader=stream.getReader(),chunks:Uint8Array[]=[]
 let length=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if(value.byteLength>max-length){void reader.cancel().catch(()=>{});throw Error('Body too large.')}
   if(value.byteLength){chunks.push(value);length+=value.byteLength}
  }
 }finally{reader.releaseLock()}
 const data=new Uint8Array(length)
 let offset=0
 for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength}
 return data.buffer
}
export async function readBoundedVoiceForm(req:Request){
 const contentType=req.headers.get('content-type')??''
 if(!/^multipart\/form-data\s*;/i.test(contentType)||contentType.length>512||!validVoiceContentLength(req.headers.get('content-length')))throw Error('Invalid voice upload.')
 const bytes=await readBoundedBytes(req.body,MAX_VOICE_MULTIPART_BYTES)
 const form=await new Response(bytes,{headers:{'content-type':contentType}}).formData()
 const seen=new Set<string>()
 for(const [key,value] of form.entries()){
  if(!['audio','expectedUserId','conversationId'].includes(key)||seen.has(key))throw Error('Unexpected voice form field.')
  seen.add(key)
  if(key==='audio'?typeof value==='string':typeof value!=='string'||value.length>128)throw Error('Invalid voice form field.')
 }
 return form
}
