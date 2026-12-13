import {db} from '../../lib/db'
import {Prisma} from '@prisma/client'
import {configuredStopWorker} from '../stream-stop-policy'
import {enableBoundPrivateInput} from '../cloudflare-stream-input'
import {mayRevealDisabledIngest} from '../stream-owner-policy'
import {requireFreshStopWorker,requireExclusivePrivateStart} from './stream-stop-worker-receipt'
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}

/** Internal certification only. A single explicitly selected input can accept
 * an encoder for at most a requested five-minute local window. The independent
 * stop worker must be configured and operationally verified before use.
 * Local deadlines are not provider-enforced billing caps. No public LIVE state. */
export async function startPrivateStreamCertification(broadcastId:string,userId:string,minutes:number,c:Config,fetcher:typeof fetch=fetch){
 const worker=configuredStopWorker(process.env)
 if(process.env.IEVENTPLUX_STREAM_START_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID!==broadcastId||process.env.IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID!==userId||!worker||!c.certificationEnabled||worker.accountId!==c.accountId||worker.apiToken!==c.apiToken||!Number.isInteger(minutes)||minutes<3||minutes>5)throw Error('Private start certification not configured.')
 const claim=await db.$transaction(async tx=>{
  await requireFreshStopWorker(c.accountId,tx)
  await requireExclusivePrivateStart(c.accountId,broadcastId,tx)
  const row=await tx.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
  if(!row||!row.inputId||!mayRevealDisabledIngest(row,userId,c.accountId)||row.broadcast.accessPolicy!=='FREE'||row.startRequestedAt||row.startDeadlineAt||row.reservedMinutes<minutes||row.reservedViewerMinutes<row.broadcast.viewerCapacity*minutes)throw Error('Exact reserved private input required.')
  if(!await tx.user.findFirst({where:{id:userId,status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}},select:{id:true}}))throw Error('Verified organizer required.')
  const startRequestedAt=new Date(),startDeadlineAt=new Date(startRequestedAt.getTime()+minutes*60000)
  const changed=await tx.streamProviderClaim.updateMany({where:{broadcastId,operationId:row.operationId,state:'DISABLED',updatedAt:row.updatedAt,stopRequestedAt:null,startRequestedAt:null,startDeadlineAt:null},data:{state:'START_PENDING',startRequestedAt,startDeadlineAt}})
  if(changed.count!==1)throw Error('Private start already claimed.')
  return {...row,inputId:row.inputId,startRequestedAt,startDeadlineAt}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
 const stillAllowed=async()=>{
  await requireFreshStopWorker(c.accountId)
  await requireExclusivePrivateStart(c.accountId,broadcastId)
  const row=await db.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
  return !!row&&row.state==='START_PENDING'&&row.operationId===claim.operationId&&row.inputId===claim.inputId&&row.startDeadlineAt?.getTime()===claim.startDeadlineAt.getTime()&&claim.startDeadlineAt.getTime()>Date.now()+30000&&row.broadcast.accessPolicy==='FREE'&&mayRevealDisabledIngest({...row,state:'DISABLED'},userId,c.accountId)&&!!await db.user.findFirst({where:{id:userId,status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}},select:{id:true}})
 }
 try{
  const result=await enableBoundPrivateInput(c,claim,stillAllowed,fetcher)
  if(result.ok&&await stillAllowed()){
   const changed=await db.streamProviderClaim.updateMany({where:{broadcastId,operationId:claim.operationId,state:'START_PENDING',stopRequestedAt:null,startDeadlineAt:claim.startDeadlineAt},data:{state:'ENABLED'}})
   if(changed.count===1)return {state:'INPUT_ENABLED' as const,deadline:claim.startDeadlineAt.toISOString()}
  }
 }catch{/* ambiguous outcome: retain durable stop obligation, never retry enable */}
 await db.streamProviderClaim.updateMany({where:{broadcastId,operationId:claim.operationId,state:'START_PENDING'},data:{state:'STOP_BOUND',stopRequestedAt:new Date()}})
 return {state:'STOP_PENDING' as const}
}
