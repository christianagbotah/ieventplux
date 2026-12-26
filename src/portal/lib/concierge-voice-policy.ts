export const MAX_VOICE_BYTES=8*1024*1024
export const MAX_VOICE_DURATION_MS=30000
export function voiceFileExtension(mime:string){
 const type=mime.split(';')[0]?.trim().toLowerCase()
 return type==='audio/webm'?'webm':type==='audio/mp4'?'m4a':type==='audio/ogg'?'ogg':type==='audio/wav'||type==='audio/x-wav'?'wav':null
}
export function validVoiceFile(mime:string,bytes:number){
 return Boolean(voiceFileExtension(mime)&&Number.isSafeInteger(bytes)&&bytes>0&&bytes<=MAX_VOICE_BYTES)
}
export function voiceTurnCurrent(start:number,current:number,open:boolean,visible:boolean,owner:string,activeOwner:string|undefined){
 return start===current&&open&&visible&&owner===activeOwner
}

/** Validate the declared container header before sending audio to a provider.
 * This is not a codec decoder or proof of the recording duration. */
export function validVoiceContainer(mime:string,bytes:Uint8Array){
 if(!validVoiceFile(mime,bytes.byteLength)||bytes.byteLength<12)return false
 const match=(offset:number,signature:number[])=>signature.every((n,i)=>bytes[offset+i]===n)
 switch(voiceFileExtension(mime)){
  case 'webm':return match(0,[0x1a,0x45,0xdf,0xa3])
  case 'm4a':return match(4,[0x66,0x74,0x79,0x70])
  case 'ogg':return match(0,[0x4f,0x67,0x67,0x53])&&bytes[4]===0
  case 'wav':return match(0,[0x52,0x49,0x46,0x46])&&match(8,[0x57,0x41,0x56,0x45])
  default:return false
 }
}
export const MAX_VOICE_MULTIPART_BYTES=MAX_VOICE_BYTES+64*1024
export function validVoiceContentLength(raw:string|null){
 if(raw===null)return true // streaming request still requires file validation
 return /^\d{1,10}$/.test(raw)&&Number(raw)>0&&Number(raw)<=MAX_VOICE_MULTIPART_BYTES
}

/** Fail closed before retaining an unverified conversation or playing a reply. */
export function validConciergeTurn(value:unknown,voice:boolean){
 if(!value||typeof value!=='object')return false
 const r=value as Record<string,unknown>
 if(typeof r.reply!=='string'||r.reply.length>20000||(r.source!==undefined&&r.source!=='AI'&&r.source!=='CATALOGUE'))return false
 if(voice&&(typeof r.transcript!=='string'||r.transcript.length>2000))return false
 if(voice&&r.transcript===''&&r.reply==='')return r.conversationId===null&&!r.audioBase64
 return typeof r.conversationId==='string'&&r.conversationId.length>0&&r.conversationId.length<=128&&r.reply.trim().length>0
}
