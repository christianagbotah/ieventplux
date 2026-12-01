import {canSubmitCreatorClip,type CreatorReview} from './creator-review'
export type CreatorVideo={uri:string;name:string;mimeType:string;size:number}
export function validCreatorVideo(file:CreatorVideo|null,maxBytes:number,cache:string|null){
 return !!file&&!!cache&&file.uri.startsWith(cache)&&['video/mp4','video/webm'].includes(file.mimeType)&&Number.isSafeInteger(file.size)&&file.size>=64&&file.size<=Math.min(maxBytes,25*1024*1024)&&Number.isSafeInteger(maxBytes)&&maxBytes>0
}
export function canSubmitNativeCreator(state:CreatorReview|null,eventId:string,file:CreatorVideo|null,rights:boolean,consent:boolean,busy:boolean,cache:string|null){
 return !!state&&validCreatorVideo(file,state.maxBytes,cache)&&canSubmitCreatorClip(state,eventId,rights,consent,busy)
}
export function acceptedCreatorClip(result:unknown,eventId:string){
 if(!result||typeof result!=='object')return false
 const asset=(result as {asset?:{id?:unknown;eventId?:unknown;kind?:unknown;status?:unknown}}).asset
 return !!asset&&typeof asset.id==='string'&&asset.id.length>0&&asset.eventId===eventId&&asset.kind==='CLIP'&&asset.status==='PROCESSING'
}
