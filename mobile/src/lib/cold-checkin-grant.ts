import type {ScannerCaptureAuthorization} from '../api/client'
import {loadDefaultKVStore} from './kv-store'

export type ColdCaptureGrant=ScannerCaptureAuthorization&{nonce:string}
const SLOT='ieventplux.checkin.cold.v1'
const MARKER=SLOT+'.marker'
const MAX_AGE=24*60*60_000
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)
export function validColdCaptureGrant(value:unknown,now=Date.now()):value is ColdCaptureGrant{
 if(!value||typeof value!=='object')return false
 const g=value as ColdCaptureGrant
 const issued=Date.parse(g.issuedAt),expires=Date.parse(g.expiresAt)
 return id(g.userId)&&id(g.eventId)&&id(g.deviceSessionId)&&id(g.nonce)&&Number.isFinite(issued)&&Number.isFinite(expires)&&issued<=now&&expires>now&&expires-issued<=MAX_AGE&&expires>issued
}
export interface GrantStorage {
 readMarker():Promise<string|null>
 writeMarker(value:string):Promise<void>
 readProtected():Promise<string|null>
 writeProtected(value:string):Promise<void>
 deleteProtected():Promise<void>
 nonce():Promise<string>
}
const marker=(g:ColdCaptureGrant)=>JSON.stringify([g.userId,g.nonce])
/** A local capture permit is NOT a login session, an admission or a server
 * bearer token. Authentication and current device authorization are required
 * again for reconciliation. One event only, on a trusted staff device. */
export function createColdCaptureAccess(store:GrantStorage){
 let opened:ColdCaptureGrant|null=null,generation=0,tail:Promise<unknown>=Promise.resolve()
 const serial=<T>(work:()=>Promise<T>)=>{const result=tail.then(work,work);tail=result.then(()=>undefined,()=>undefined);return result}
 function lock(){generation++;opened=null}
 const active=(grant:ColdCaptureGrant)=>opened===grant&&validColdCaptureGrant(grant)
 function disarm(){
  lock()
  return serial(async()=>{
   // Either clearing the marker or deleting the protected slot blocks access.
   let markerCleared=false,deleted=false
   try{await store.writeMarker('disabled');markerCleared=true}catch{}
   try{await store.deleteProtected();deleted=true}catch{}
   if(!markerCleared&&!deleted)throw Error('Could not disable offline restart access. Do not share this device.')
  })
 }
 return {
  lock,active,disarm,
  retainOnly(owner:string){
   lock()
   return serial(async()=>{
    const raw=await store.readMarker()
    if(!raw||raw==='disabled')return
    let previous:unknown
    try{previous=JSON.parse(raw)}catch{}
    if(Array.isArray(previous)&&previous[0]===owner)return
    await store.writeMarker('disabled')
   })
  },
  arm(auth:ScannerCaptureAuthorization,allowed:()=>boolean){
   lock();const rev=generation
   return serial(async()=>{
    if(!allowed()||rev!==generation)throw Error('Scanner account changed.')
    const g:ColdCaptureGrant={userId:auth.userId,eventId:auth.eventId,deviceSessionId:auth.deviceSessionId,issuedAt:auth.issuedAt,expiresAt:auth.expiresAt,nonce:await store.nonce()}
    if(!validColdCaptureGrant(g)||!allowed()||rev!==generation)throw Error('Scanner authorization expired.')
    await store.writeMarker('disabled')
    await store.writeProtected(JSON.stringify(g))
    if(!allowed()||rev!==generation||!validColdCaptureGrant(g))throw Error('Scanner authorization changed.')
    await store.writeMarker(marker(g))
   })
  },
  open(allowed:()=>boolean){
   lock();const rev=generation
   return serial(async()=>{
    if(!allowed())throw Error('Offline restart capture is not available.')
    const m=await store.readMarker()
    if(!m||m==='disabled')throw Error('No offline restart permission. Enable it while signed in and connected.')
    const raw=await store.readProtected()
    let g:unknown
    try{g=raw?JSON.parse(raw):null}catch{}
    if(!validColdCaptureGrant(g)||marker(g)!==m||await store.readMarker()!==m||rev!==generation||!allowed())throw Error('Offline restart permission is invalid, expired or no longer available.')
    opened=Object.freeze(g)
    return opened
   })
  },
  async confirm(grant:ColdCaptureGrant){
   if(!active(grant)||await store.readMarker()!==marker(grant)||!active(grant))throw Error('Offline scanner is locked. Unlock again.')
  },
 }
}
const access=createColdCaptureAccess({
 readMarker:async()=> (await loadDefaultKVStore()).getItem(MARKER),
 writeMarker:async value=> (await loadDefaultKVStore()).setItem(MARKER,value),
 readProtected:async()=>{
  const s=await import('expo-secure-store')
  if(!await s.isAvailableAsync()||!s.canUseBiometricAuthentication())throw Error('Biometric-protected storage is unavailable. Enable supported device biometrics first.')
  return s.getItemAsync(SLOT,{requireAuthentication:true,keychainAccessible:s.WHEN_UNLOCKED_THIS_DEVICE_ONLY,authenticationPrompt:'Unlock offline ticket capture'})
 },
 writeProtected:async value=>{
  const s=await import('expo-secure-store')
  if(!await s.isAvailableAsync()||!s.canUseBiometricAuthentication())throw Error('Biometric-protected storage is unavailable. Enable supported device biometrics first.')
  await s.setItemAsync(SLOT,value,{requireAuthentication:true,keychainAccessible:s.WHEN_UNLOCKED_THIS_DEVICE_ONLY,authenticationPrompt:'Authorize offline ticket capture'})
 },
 deleteProtected:async()=>{const s=await import('expo-secure-store');await s.deleteItemAsync(SLOT,{requireAuthentication:true})},
 nonce:async()=>{const c=await import('expo-crypto');return Array.from(await c.getRandomBytesAsync(16),b=>b.toString(16).padStart(2,'0')).join('')},
})
export const lockColdCapture=access.lock
export const disarmColdCapture=access.disarm
export const retainColdCaptureFor=access.retainOnly
export const armColdCapture=access.arm
export const openColdCapture=access.open
export const coldCaptureActive=access.active
export const confirmColdCapture=access.confirm
