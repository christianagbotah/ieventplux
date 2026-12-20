import {coarseGhanaPin} from './service-location-catalogue'
import {SERVICE_CATEGORIES,AVAILABILITY_MAX_MS} from './service-directory-policy'
import {eligibleProvider,type ProviderState} from './service-provider-lifecycle'
export const PRESENCE_TTL_MS=90_000
export const PRESENCE_SESSION_MS=15*60_000
const validSession=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s)
export function parsePresenceAction(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid presence')
 const x=raw as Record<string,unknown>
 if(x.action==='STOP'&&Object.keys(x).length===2&&validSession(x.sessionId))return {action:'STOP' as const,sessionId:x.sessionId}
 if(x.action==='START'&&Object.keys(x).length===4&&x.consent===true)return {action:'START' as const,pin:coarseGhanaPin({latitude:x.latitude,longitude:x.longitude})}
 if(x.action==='HEARTBEAT'&&Object.keys(x).length===4&&validSession(x.sessionId))return {action:'HEARTBEAT' as const,sessionId:x.sessionId,pin:coarseGhanaPin({latitude:x.latitude,longitude:x.longitude})}
 throw new Error('Explicit foreground location consent required')
}
export function presenceEligible(p:ProviderState,now:Date){
 return eligibleProvider(p,now)&&p.published&&SERVICE_CATEGORIES.some(c=>c.id===p.category&&!c.regulated)&&p.availabilityState==='AVAILABLE'&&!!p.lastConfirmedAt&&p.lastConfirmedAt<=now&&now.getTime()-p.lastConfirmedAt.getTime()<=AVAILABILITY_MAX_MS&&!!p.availableUntil&&p.availableUntil>now
}
export function presenceDeadline(start:Date,now:Date,availableUntil:Date){
 const expiresAt=new Date(Math.min(start.getTime()+PRESENCE_SESSION_MS,now.getTime()+PRESENCE_TTL_MS,availableUntil.getTime()))
 return start<=now&&expiresAt>now?expiresAt:null
}
