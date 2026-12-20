import {createHash,randomBytes} from 'node:crypto'

export const MAX_PROOF_ROSTER=5000
export const PROOF_ROSTER_TTL_MS=24*60*60*1000
export function rosterProofInput(eventId:string,salt:string,credential:string){
 return JSON.stringify(['ieventplux-roster-proof-v1',eventId,salt,credential])
}
export function rosterFingerprint(eventId:string,salt:string,credential:string){
 return createHash('sha256').update(rosterProofInput(eventId,salt,credential)).digest('hex')
}
export function createProofRoster(eventId:string,tickets:{id:string;code:string;status:string}[],sign:(id:string,code:string)=>string,now=Date.now(),validUntil=Infinity){
 if(tickets.length>MAX_PROOF_ROSTER)throw Error('Roster exceeds offline verification limit.')
 const salt=randomBytes(16).toString('hex')
 return {format:'proof-v1' as const,salt,expiresAt:new Date(Math.min(now+PROOF_ROSTER_TTL_MS,validUntil)).toISOString(),rosterVersion:'proof-'+salt,count:tickets.length,tickets:tickets.map(t=>({
  qrDigest:rosterFingerprint(eventId,salt,sign(t.id,t.code)),
  // Only high-entropy platform-issued manual codes are eligible for a
  // persisted proof. Older/custom codes require online server verification.
  codeDigest:/^TKT-[0-9A-F]{14}$/.test(t.code)?rosterFingerprint(eventId,salt,t.code):null,
  status:t.status==='VALID'?'VALID':'NOT_VALID',
 }))}
}
