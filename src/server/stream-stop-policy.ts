/** A pending stop is durable even before provider identity is reconciled.
 * A current organizer owner may request a stop after ownership transfer.
 * Only the internal processor can mark a bound input stopped. */
type StopClaim={accountId:string;operationId:string;inputId:string|null;state:string;stopRequestedAt:Date|null;updatedAt:Date}
export function mayRequestStreamStop(row:(StopClaim&{broadcast:{event:{org:{ownerId:string}}}})|null,userId:string){
 return Boolean(row&&row.broadcast.event.org.ownerId===userId&&['CLAIMED','UNKNOWN','DISABLED','STOP_BOUND','STOPPED','START_PENDING','ENABLED'].includes(row.state))
}
export function mayProcessStreamStop(row:StopClaim|null,accountId:string,configuredAccount:string|undefined){
 return Boolean(row&&accountId===configuredAccount&&row.accountId===accountId&&['DISABLED','STOP_BOUND'].includes(row.state)&&row.inputId&&row.stopRequestedAt)
}
export function verifiedStreamStop(inputId:string,evidence:{inputId:string;enabled:boolean;status:string}){
 return evidence.inputId===inputId&&evidence.enabled===false&&evidence.status==='NOT_CONNECTED'
}

/** The stop worker is separately opt-in. Never select another account or unbound input. */
export const STREAM_STOP_BATCH=2
export const STREAM_STOP_RETRY_MS=120_000
export function configuredStopWorker(settings:Record<string,string|undefined>){
 const accountId=settings.CF_STREAM_ACCOUNT_ID,apiToken=settings.CF_STREAM_API_TOKEN
 if(settings.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||settings.IEVENTPLUX_STREAM_STOP_WORKER_ENABLED!=='yes'||!accountId||!apiToken||!/^[a-f0-9]{32}$/.test(accountId)||!/^[A-Za-z0-9_-]{20,256}$/.test(apiToken))return null
 return {accountId,apiToken,certificationEnabled:true}
}
export function streamStopRetryDue(row:StopClaim,accountId:string,now:Date){
 return mayProcessStreamStop(row,accountId,accountId)&&row.updatedAt.getTime()<=now.getTime()-STREAM_STOP_RETRY_MS
}

/** Explicit stop-only recovery of an independently observed UID. Do not
 * reassign the original owner, recreate an input, or release any budget. */
export function mayReconcilePendingStop(row:StopClaim|null,accountId:string,configuredAccount:string|undefined,operationId:string,inputId:string){
 return Boolean(row&&accountId===configuredAccount&&row.accountId===accountId&&row.operationId===operationId&&['CLAIMED','UNKNOWN'].includes(row.state)&&row.inputId===null&&row.stopRequestedAt&&/^[a-f0-9]{32}$/.test(inputId))
}

export type StudioStopState='UNBOUND'|'BOUND'|'STOP_PENDING'|'STOPPED'
export function studioStopProjection(row:Pick<StopClaim,'state'|'stopRequestedAt'|'inputId'>|null,owner:boolean){
 if(!row)return {providerBound:false,stopState:null,canRequestStop:false}
 const stopState:StudioStopState=row.state==='STOPPED'?'STOPPED':row.stopRequestedAt?'STOP_PENDING':row.inputId?'BOUND':'UNBOUND'
 return {providerBound:true,stopState,canRequestStop:owner&&['CLAIMED','UNKNOWN','DISABLED','STOP_BOUND','START_PENDING','ENABLED'].includes(row.state)&&!row.stopRequestedAt}
}

/** A stale or expired start is stop-only. Never retry an enable. Pending
 * writes get a cooldown before a competing disable can be attempted. */
export function certificationStopDue(row:StopClaim&{startRequestedAt:Date|null;startDeadlineAt:Date|null},accountId:string,now:Date){
 if(row.accountId!==accountId||!row.inputId||!['START_PENDING','ENABLED'].includes(row.state))return false
 if(row.updatedAt.getTime()>now.getTime()-STREAM_STOP_RETRY_MS)return false
 return !!row.stopRequestedAt||!row.startRequestedAt||!row.startDeadlineAt||row.startDeadlineAt<=now||row.state==='START_PENDING'
}
