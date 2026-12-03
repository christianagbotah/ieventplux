export const CONCIERGE_RECORD_SECONDS=30
export const CONCIERGE_AUDIO_BYTES=2*1024*1024
export type ConciergeTurn={role:'user'|'assistant';text:string;source?:'AI'|'CATALOGUE'}
export type ConciergeResponse={conversationId:string|null;reply:string;transcript?:string;note?:string|null;ttsNote?:string|null;source?:'AI'|'CATALOGUE'}
export function validConciergeReply(value:unknown,voice:boolean):value is ConciergeResponse{
 if(!value||typeof value!=='object')return false
 const r=value as ConciergeResponse
 if(typeof r.reply!=='string'||r.reply.length>20000||(r.source!==undefined&&r.source!=='AI'&&r.source!=='CATALOGUE'))return false
 if(voice&&typeof r.transcript!=='string')return false
 if(voice&&r.transcript===''&&r.reply==='')return r.conversationId===null
 return typeof r.conversationId==='string'&&r.conversationId.length>0&&r.conversationId.length<=128&&r.reply.trim().length>0
}
export function validConciergeAudio(file:{uri:string;mimeType:string;size:number},cache:string|null){
 return !!cache&&file.uri.startsWith(cache)&&file.mimeType==='audio/mp4'&&Number.isSafeInteger(file.size)&&file.size>0&&file.size<=CONCIERGE_AUDIO_BYTES
}
