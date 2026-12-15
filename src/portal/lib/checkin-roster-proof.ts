/** Advisory roster fingerprints are never admission receipts. */
export const MAX_ROSTER_TICKETS=5000
export const MAX_ROSTER_AGE_MS=24*60*60*1000
export const MAX_ROSTER_BYTES=1024*1024
export type ProofRow={qrDigest:string;codeDigest:string|null;status:'VALID'|'NOT_VALID'}
export type ProofRoster={eventId:string;format:'proof-v1';salt:string;expiresAt:string;rosterVersion:string;savedAt:string;count:number;tickets:ProofRow[]}
const digest=/^[a-f0-9]{64}$/
const fail=():never=>{throw Error('Invalid or expired offline roster. Download a fresh snapshot while connected.')}
export function rosterFresh(roster:ProofRoster,now=Date.now()){
 const saved=Date.parse(roster.savedAt),expires=Date.parse(roster.expiresAt)
 return Number.isFinite(saved)&&Number.isFinite(expires)&&saved<=now&&now-saved<=MAX_ROSTER_AGE_MS&&expires>now&&expires-saved<=MAX_ROSTER_AGE_MS
}
/** Reproject only the expected fingerprint fields, even if an API includes
 * additional information. Never persist ticket identifiers or holder names. */
export function validateProofRoster(raw:unknown,eventId:string,now=Date.now()):ProofRoster{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail()
 const r=raw as ProofRoster
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(eventId)||r.eventId!==eventId||r.format!=='proof-v1'||typeof r.salt!=='string'||!/^[a-f0-9]{32}$/.test(r.salt)||r.rosterVersion!=='proof-'+r.salt||typeof r.savedAt!=='string'||typeof r.expiresAt!=='string'||!rosterFresh(r,now)||!Array.isArray(r.tickets)||r.count!==r.tickets.length||r.count>MAX_ROSTER_TICKETS)return fail()
 const tickets=r.tickets.map(t=>{
  if(!t||typeof t.qrDigest!=='string'||!digest.test(t.qrDigest)||!(t.codeDigest===null||(typeof t.codeDigest==='string'&&digest.test(t.codeDigest)))||!['VALID','NOT_VALID'].includes(t.status))return fail()
  return {qrDigest:t.qrDigest,codeDigest:t.codeDigest,status:t.status}
 })
 const result:ProofRoster={eventId,format:'proof-v1',salt:r.salt,expiresAt:r.expiresAt,rosterVersion:r.rosterVersion,savedAt:r.savedAt,count:r.count,tickets}
 if(new TextEncoder().encode(JSON.stringify(result)).byteLength>MAX_ROSTER_BYTES)return fail()
 return result
}
export function rosterFromResponse(raw:unknown,eventId:string,now=Date.now()){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail()
 const r=raw as {event?:{id?:string}}
 if(r.event?.id!==eventId)return fail()
 return validateProofRoster({...raw,eventId,savedAt:new Date(now).toISOString()},eventId,now)
}
export type AdvisoryVerdict='ROSTER_MATCH'|'ROSTER_NOT_VALID'|'NOT_ON_ROSTER'|'NO_ROSTER'
export async function verifyWebRoster(roster:ProofRoster|null,eventId:string,payload:string):Promise<AdvisoryVerdict>{
 if(!roster||roster.eventId!==eventId||!rosterFresh(roster))return 'NO_ROSTER'
 const raw=payload.trim(),qr=/^IEVX1\.[A-Za-z0-9_-]{1,128}\.[a-f0-9]{24}$/.test(raw),code=/^TKT-[a-f0-9]{14}$/i.test(raw)
 if(!qr&&!code)return 'NOT_ON_ROSTER'
 try{
  const value=JSON.stringify(['ieventplux-roster-proof-v1',eventId,roster.salt,qr?raw:raw.toUpperCase()])
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  if(!rosterFresh(roster))return 'NO_ROSTER'
  const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  const ticket=roster.tickets.find(t=>(qr?t.qrDigest:t.codeDigest)===hex)
  return !ticket?'NOT_ON_ROSTER':ticket.status==='VALID'?'ROSTER_MATCH':'ROSTER_NOT_VALID'
 }catch{return 'NO_ROSTER'}
}
export function advisoryMessage(verdict:AdvisoryVerdict){
 return verdict==='ROSTER_MATCH'?'Exact credential matched the downloaded snapshot. Pending server verification.':verdict==='ROSTER_NOT_VALID'?'Snapshot marks this credential ineligible. Server verification required.':verdict==='NOT_ON_ROSTER'?'Credential not on the snapshot; it may be stale. Server verification required.':'No current roster available. Server verification required.'
}
