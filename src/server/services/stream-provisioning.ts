import {db} from '../../lib/db'
import {Prisma} from '@prisma/client'
import {randomUUID} from 'node:crypto'
import {streamConfigValid} from '../cloudflare-stream-readiness'
import {provisionDisabledInput,observeBoundInput} from '../cloudflare-stream-input'
import {mayReconcilePendingStop} from '../stream-stop-policy'
import {reserveStreamUsage,configuredStreamBudget} from '../stream-reservation-policy'
/** Internal owner-only certification workflow. Never invoke from an attendee route.
 * External writes remain gated; no automatic retry of CLAIMED or UNKNOWN.
 * Account reservations remain held until an independently approved reconciliation.
 */
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}
type Limits={minutes:number}
export async function provisionOwnedStream(broadcastId:string,userId:string,c:Config,limits:Limits){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||!c.certificationEnabled||!streamConfigValid(c)||!/^([a-f0-9]{32})$/.test(c.accountId))throw Error('Stream certification is disabled.')
 // Budget authority belongs to the server, never to the organizer/request.
 const caps=configuredStreamBudget(c.accountId,{
  accountId:process.env.CF_STREAM_ACCOUNT_ID,
  minutes:process.env.IEVENTPLUX_STREAM_MAX_RESERVED_MINUTES,
  viewerMinutes:process.env.IEVENTPLUX_STREAM_MAX_RESERVED_VIEWER_MINUTES,
 })
 const claim=await db.$transaction(async tx=>{
  const b=await tx.liveBroadcast.findUnique({where:{id:broadcastId},include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}})
  if(!b||b.status!=='SCHEDULED'||b.event.deletedAt||b.event.org.deletedAt||b.event.org.status!=='ACTIVE'||b.event.org.ownerId!==userId||!['PUBLISHED','LIVE'].includes(b.event.status))throw Error('Active event owner required.')
  if(await tx.streamProviderClaim.findUnique({where:{broadcastId}}))throw Error('Existing claim requires independent reconciliation.')
  const usage=await tx.streamProviderClaim.aggregate({where:{accountId:c.accountId},_sum:{reservedMinutes:true,reservedViewerMinutes:true}})
  const budget=reserveStreamUsage(limits.minutes,b.viewerCapacity,caps.maxAccountMinutes,caps.maxAccountViewerMinutes,usage._sum.reservedMinutes??0,usage._sum.reservedViewerMinutes??0)
  return tx.streamProviderClaim.create({data:{broadcastId,accountId:c.accountId,operationId:randomUUID(),ownerId:userId,...budget}})
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
 const result=await provisionDisabledInput(c,claim)
 if(!result.ok){
  await db.streamProviderClaim.updateMany({where:{broadcastId,operationId:claim.operationId,state:'CLAIMED'},data:{state:'UNKNOWN'}})
  return {state:'UNKNOWN' as const}
 }
 const verified=await db.streamProviderClaim.updateMany({where:{broadcastId,operationId:claim.operationId,state:'CLAIMED'},data:{state:'DISABLED',inputId:result.evidence.inputId}})
 if(verified.count!==1)throw Error('Provisioning requires reconciliation.')
 return {state:'DISABLED' as const}
}
/** Exact candidate UID must be supplied from independent operator observation.
 * No provider listing or automatic retry; no reassignment of a bound input. */
export async function reconcileOwnedStream(broadcastId:string,userId:string,inputId:string,c:Config){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||!c.certificationEnabled)throw Error('Stream certification is disabled.')
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
 if(!row||row.ownerId!==userId||row.broadcast.event.org.ownerId!==userId||row.broadcast.event.deletedAt||row.broadcast.event.org.deletedAt||row.broadcast.event.org.status!=='ACTIVE'||row.broadcast.status!=='SCHEDULED'||!['CLAIMED','UNKNOWN'].includes(row.state)||row.inputId!==null)throw Error('Existing unbound owner claim required.')
 const observed=await observeBoundInput(c,{...row,inputId},fetch,false)
 if(!observed.ok)throw Error('Provider identity not confirmed.')
 const updated=await db.streamProviderClaim.updateMany({where:{broadcastId,operationId:row.operationId,state:row.state,inputId:null},data:{state:'DISABLED',inputId}})
 if(updated.count!==1)throw Error('Claim changed.')
 return {state:'DISABLED' as const}
}

/** Trusted internal operator only. Supply an independently identified UID for
 * an unbound pending-stop claim; no listing, provisioning or enable action.
 * Reconciliation is still possible after ownership transfer or cancellation.
 * A provider input that is not independently proven disabled is held. */
export async function reconcilePendingStreamStop(broadcastId:string,inputId:string,c:Config){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||!c.certificationEnabled||!streamConfigValid(c)||c.accountId!==process.env.CF_STREAM_ACCOUNT_ID)throw Error('Stream certification is disabled.')
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId}})
 if(!row||!row.stopRequestedAt||!mayReconcilePendingStop(row,c.accountId,process.env.CF_STREAM_ACCOUNT_ID))throw Error('Unbound pending stop required.')
 const observed=await observeBoundInput(c,{...row,inputId},fetch,false)
 if(!observed.ok)throw Error('Provider identity and disabled state not confirmed.')
 const updated=await db.streamProviderClaim.updateMany({
  where:{broadcastId,accountId:row.accountId,operationId:row.operationId,state:row.state,inputId:null,stopRequestedAt:row.stopRequestedAt,updatedAt:row.updatedAt},
  data:{state:'DISABLED',inputId:observed.evidence.inputId}
 })
 if(updated.count!==1)throw Error('Claim changed; independent reconciliation required.')
 return {state:'STOP_PENDING' as const}
}
