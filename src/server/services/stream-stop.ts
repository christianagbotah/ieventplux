import {db} from '../../lib/db'
import {Prisma} from '@prisma/client'
import {disableBoundInput,observeBoundInput} from '../cloudflare-stream-input'
import {mayRequestStreamStop,mayProcessStreamStop,verifiedStreamStop,mayReconcilePendingStop} from '../stream-stop-policy'
export class StreamStopRequestError extends Error {
 constructor(public readonly code:'FORBIDDEN'|'CONFLICT'){super(code==='FORBIDDEN'?'Current broadcast owner required.':'Stream claim changed. Refresh and retry.')}
}
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}
/** Persist an owner-authorized stop request without any provider call. Unknown
 * claims remain reserved and can be reconciled independently before stopping. */
export async function requestOwnedStreamStop(broadcastId:string,userId:string){
 return db.$transaction(async tx=>{
  const row=await tx.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true}}}}}}}})
  if(!row||!mayRequestStreamStop(row,userId))throw new StreamStopRequestError('FORBIDDEN')
  if(row.state==='STOPPED')return {state:'STOPPED' as const}
  if(!row.stopRequestedAt){
   const updated=await tx.streamProviderClaim.updateMany({where:{broadcastId,operationId:row.operationId,state:row.state,updatedAt:row.updatedAt,stopRequestedAt:null},data:{stopRequestedAt:new Date()}})
   if(updated.count!==1)throw new StreamStopRequestError('CONFLICT')
  }
  return {state:'STOP_PENDING' as const}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
}
/** Internal certification processor. Repeated attempts first read exact provider
 * identity/state, never clear a reservation, and only finish on verified disconnection.
 * The separately gated worker may invoke this for exact bound pending claims. */
export async function processRequestedStreamStop(broadcastId:string,c:Config,fetcher:typeof fetch=fetch){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||!c.certificationEnabled)throw Error('Stream certification is disabled.')
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId}})
 if(!row||!row.inputId||!row.stopRequestedAt||!mayProcessStreamStop(row,c.accountId,process.env.CF_STREAM_ACCOUNT_ID))throw Error('Bound pending stop required.')
 const result=await disableBoundInput(c,{...row,inputId:row.inputId},fetcher)
 if(!result.ok||!verifiedStreamStop(row.inputId,result.evidence))return {state:'STOP_PENDING' as const}
 const changed=await db.streamProviderClaim.updateMany({where:{broadcastId,accountId:row.accountId,operationId:row.operationId,inputId:row.inputId,state:row.state,updatedAt:row.updatedAt,stopRequestedAt:row.stopRequestedAt},data:{state:'STOPPED'}})
 if(changed.count!==1)throw Error('Stream stop requires reconciliation.')
 return {state:'STOPPED' as const}
}

/** Internal operator-only reconciliation for an already requested stop.
 * The UID and operation ID must come from independent observation. This
 * remains safe after transfer or cancellation: no owner changes, ingest
 * reveal, enable, deletion, discovery, or release of reservations. STOP_BOUND
 * is deliberately not DISABLED: observation may find a connected input. */
export async function reconcilePendingStreamStop(broadcastId:string,operationId:string,inputId:string,c:Config,fetcher:typeof fetch=fetch){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_STOP_RECONCILIATION_ENABLED!=='yes'||!c.certificationEnabled)throw Error('Stream stop reconciliation is disabled.')
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId}})
 if(!row||!mayReconcilePendingStop(row,c.accountId,process.env.CF_STREAM_ACCOUNT_ID,operationId,inputId))throw Error('Exact unbound pending stop required.')
 const result=await observeBoundInput(c,{...row,inputId},fetcher)
 if(!result.ok||result.evidence.inputId!==inputId)throw Error('Provider identity not confirmed.')
 const changed=await db.streamProviderClaim.updateMany({where:{broadcastId,accountId:row.accountId,operationId:row.operationId,state:row.state,inputId:null,updatedAt:row.updatedAt,stopRequestedAt:row.stopRequestedAt},data:{state:'STOP_BOUND',inputId}})
 if(changed.count!==1)throw Error('Claim changed during reconciliation.')
 return {state:'STOP_PENDING' as const}
}
