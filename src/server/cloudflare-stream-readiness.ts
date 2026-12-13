/** Read-only account capability probe. No provisioning, ingest keys or playback
 * tokens are returned. A readable account is NOT proof of write permission. */
type Settings={accountId?:string;apiToken?:string}
export type StreamReadiness={configured:boolean;readAccess:'NOT_CONFIGURED'|'VERIFIED'|'DENIED'|'UNVERIFIED';writeAccess:'NOT_VERIFIED';lifecycle:'DISABLED'}
const response=(configured:boolean,readAccess:StreamReadiness['readAccess']):StreamReadiness=>({configured,readAccess,writeAccess:'NOT_VERIFIED',lifecycle:'DISABLED'})
export const streamAccountIdValid=(value:unknown)=>typeof value==='string'&&/^[a-fA-F0-9]{32}$/.test(value)
export const streamApiTokenValid=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9_-]{20,256}$/.test(value)
export function streamConfigValid(config:Settings){
 return streamAccountIdValid(config.accountId)&&streamApiTokenValid(config.apiToken)
}
export async function probeStreamReadiness(config:Settings,fetcher:typeof fetch=fetch):Promise<StreamReadiness>{
 if(!streamConfigValid(config))return response(false,'NOT_CONFIGURED')
 try{
  const r=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+config.accountId+'/stream/live_inputs',{
   method:'GET',headers:{Authorization:'Bearer '+config.apiToken,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
  })
  if(r.status===401||r.status===403)return response(true,'DENIED')
  if(!r.ok)return response(true,'UNVERIFIED')
  const body:unknown=await r.json()
  if(!body||typeof body!=='object'||Array.isArray(body))return response(true,'UNVERIFIED')
  const envelope=body as Record<string,unknown>,result=envelope.result
  if(envelope.success!==true||!Array.isArray(envelope.errors)||envelope.errors.length||!result||typeof result!=='object'||Array.isArray(result))return response(true,'UNVERIFIED')
  const data=result as Record<string,unknown>
  if(!Array.isArray(data.liveInputs)||data.liveInputs.some(x=>!x||typeof x!=='object'||typeof x.uid!=='string'||!/^[a-fA-F0-9]{32}$/.test(x.uid)))return response(true,'UNVERIFIED')
  return response(true,'VERIFIED')
 }catch{return response(true,'UNVERIFIED')}
}
