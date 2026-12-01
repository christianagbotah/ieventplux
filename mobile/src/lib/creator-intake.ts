import {canSubmitCreatorClip,type CreatorReview} from './creator-review'
export type CreatorVideo={uri:string;name:string;mimeType:string;size:number}
export function isCreatorCacheFile(uri:string,cache:string|null){
 if(!cache||!cache.startsWith('file:///')||!cache.endsWith('/')||!uri.startsWith(cache))return false
 const relative=uri.slice(cache.length)
 if(!relative||relative.includes('?')||relative.includes('#'))return false
 try{
  return relative.split('/').every(part=>{
   const decoded=decodeURIComponent(part)
   return !!decoded&&decoded!=='.'&&decoded!=='..'&&!decoded.includes('/')&&!decoded.includes(String.fromCharCode(92))&&!decoded.includes('%')&&!Array.from(decoded).some(c=>c.charCodeAt(0)<32)
  })
 }catch{return false}
}
export function validCreatorVideo(file:CreatorVideo|null,maxBytes:number,cache:string|null){
 return !!file&&isCreatorCacheFile(file.uri,cache)&&['video/mp4','video/webm'].includes(file.mimeType)&&Number.isSafeInteger(file.size)&&file.size>=64&&file.size<=Math.min(maxBytes,25*1024*1024)&&Number.isSafeInteger(maxBytes)&&maxBytes>0
}
export function canSubmitNativeCreator(state:CreatorReview|null,eventId:string,file:CreatorVideo|null,rights:boolean,consent:boolean,busy:boolean,cache:string|null){
 return !!state&&validCreatorVideo(file,state.maxBytes,cache)&&canSubmitCreatorClip(state,eventId,rights,consent,busy)
}
export function acceptedCreatorClip(result:unknown,eventId:string){
 if(!result||typeof result!=='object')return false
 const asset=(result as {asset?:{id?:unknown;eventId?:unknown;kind?:unknown;status?:unknown}}).asset
 return !!asset&&typeof asset.id==='string'&&asset.id.length>0&&asset.eventId===eventId&&asset.kind==='CLIP'&&asset.status==='PROCESSING'
}
