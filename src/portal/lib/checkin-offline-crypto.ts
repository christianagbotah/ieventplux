/** Browser-local encryption, not protection against compromised same-origin
 * scripts or an unlocked browser profile. Keys are nonextractable CryptoKeys
 * and are never sent to a server. */
export const MAX_PENDING_AGE_MS=72*60*60*1000
export type ScanContext={eventId:string;clientScanId:string;at:string;deviceSessionId?:string|null}
export type SealedCredential={iv:Uint8Array;ciphertext:ArrayBuffer}
const encoder=new TextEncoder()
const aad=(scope:string,keyId:string,context:ScanContext)=>encoder.encode(JSON.stringify(context.deviceSessionId===undefined?['ieventplux-checkin-v2',scope,keyId,context.eventId,context.clientScanId,context.at]:['ieventplux-checkin-v3',scope,keyId,context.eventId,context.clientScanId,context.at,context.deviceSessionId]))
export function pendingCredentialFresh(at:string,now=Date.now()):boolean{
 const captured=Date.parse(at)
 return Number.isFinite(captured)&&captured<=now+5*60*1000&&now-captured<=MAX_PENDING_AGE_MS
}
export async function createOfflineScanKey():Promise<CryptoKey>{
 if(!globalThis.crypto?.subtle)throw Error('Secure browser storage is unavailable. Offline capture is disabled.')
 return crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function sealScanCredential(key:CryptoKey,scope:string,keyId:string,context:ScanContext,payload:string):Promise<SealedCredential>{
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(scope,keyId,context),tagLength:128},key,encoder.encode(payload))
 return {iv,ciphertext}
}
export async function openScanCredential(key:CryptoKey,scope:string,keyId:string,context:ScanContext,sealed:SealedCredential):Promise<string>{
 if(!(sealed.iv instanceof Uint8Array)||sealed.iv.length!==12||!(sealed.ciphertext instanceof ArrayBuffer)||sealed.ciphertext.byteLength<17||sealed.ciphertext.byteLength>8210)throw Error('Invalid protected scan record.')
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(sealed.iv),additionalData:aad(scope,keyId,context),tagLength:128},key,sealed.ciphertext)
 return new TextDecoder('utf-8',{fatal:true}).decode(raw)
}
