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
