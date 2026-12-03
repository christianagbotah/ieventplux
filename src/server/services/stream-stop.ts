import {db} from '../../lib/db'
import {Prisma} from '@prisma/client'
import {disableBoundInput} from '../cloudflare-stream-input'
import {mayRequestStreamStop,mayProcessStreamStop,verifiedStreamStop} from '../stream-stop-policy'
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}
/** Internal-only. Persist the stop request without any provider call. Unknown
 * claims remain reserved and can be reconciled independently before stopping. */
export async function requestOwnedStreamStop(broadcastId:string,userId:string){
 return db.$transaction(async tx=>{
  const row=await tx.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true}}}}}}}})
  if(!row||!mayRequestStreamStop(row,userId))throw Error('Current broadcast owner required.')
  if(row.state==='STOPPED')return {state:'STOPPED' as const}
  if(!row.stopRequestedAt){
   const updated=await tx.streamProviderClaim.updateMany({where:{broadcastId,operationId:row.operationId,state:row.state,updatedAt:row.updatedAt,stopRequestedAt:null},data:{stopRequestedAt:new Date()}})
   if(updated.count!==1)throw Error('Stream claim changed.')
  }
  return {state:'STOP_PENDING' as const}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
}
/** Internal certification processor. Repeated attempts first read exact provider
 * identity/state, never clear a reservation, and only finish on verified disconnection.
 * No public route or scheduled worker invokes this yet. */
export async function processRequestedStreamStop(broadcastId:string,c:Config){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||!c.certificationEnabled)throw Error('Stream certification is disabled.')
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId}})
 if(!row||!row.inputId||!row.stopRequestedAt||!mayProcessStreamStop(row,c.accountId,process.env.CF_STREAM_ACCOUNT_ID))throw Error('Bound pending stop required.')
 const result=await disableBoundInput(c,{...row,inputId:row.inputId})
 if(!result.ok||!verifiedStreamStop(row.inputId,result.evidence))return {state:'STOP_PENDING' as const}
 const changed=await db.streamProviderClaim.updateMany({where:{broadcastId,accountId:row.accountId,operationId:row.operationId,inputId:row.inputId,state:row.state,updatedAt:row.updatedAt,stopRequestedAt:row.stopRequestedAt},data:{state:'STOPPED'}})
 if(changed.count!==1)throw Error('Stream stop requires reconciliation.')
 return {state:'STOPPED' as const}
}
