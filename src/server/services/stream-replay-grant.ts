import {Prisma} from '@prisma/client'
import {db} from '../../lib/db'
import {requireReadableBroadcast} from '../broadcast-read-access'
import {observePrivateRecording,mintPrivatePlayback} from '../cloudflare-stream-media'
import {streamConfigValid} from '../cloudflare-stream-readiness'
import {privateRecordingScope,privateRecordingEligible} from '../private-recording-completion-policy'
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}

function replayBudget(c:Config){
 const value=process.env.IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED!=='yes'||!c.certificationEnabled||!streamConfigValid(c)||c.accountId!==process.env.CF_STREAM_ACCOUNT_ID||!value||!/^\d{1,10}$/.test(value)||Number(value)<2||Number(value)>2147483647)throw Error('Replay certification requires an explicit bounded budget.')
 return Number(value)
}
async function eligible(tx:Prisma.TransactionClient,broadcastId:string,userId:string,accountId:string){
 const {row}=await requireReadableBroadcast(broadcastId,userId,tx)
 // Initial private certification supports only free replays. Paid and invited
 // provider playback require independent policy and payment acceptance.
 if(row.accessPolicy!=='FREE'||!['PUBLISHED','LIVE','ENDED'].includes(row.event.status))throw Error('Eligible free replay required.')
 if(row.status!=='ENDED'){
  if(!privateRecordingScope(process.env,broadcastId,userId))throw Error('Private recording scope required.')
  const privateClaim=await tx.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
  if(!privateClaim||privateClaim.accountId!==accountId||!privateRecordingEligible(privateClaim,userId))throw Error('Completed private encoder test required.')
 }
 if(!await tx.user.findFirst({where:{id:userId,status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}},select:{id:true}}))throw Error('Verified viewer required.')
 const claim=await tx.streamProviderClaim.findUnique({where:{broadcastId}})
 if(!claim||claim.accountId!==accountId||claim.state!=='STOPPED'||!claim.stopRequestedAt||!claim.inputId||!claim.recordingId||!claim.recordingVerifiedAt||!claim.recordingDurationSeconds||!Number.isFinite(claim.recordingDurationSeconds)||claim.recordingDurationSeconds<=0)throw Error('Verified private recording required.')
 return {...claim,inputId:claim.inputId,recordingId:claim.recordingId,recordingDurationSeconds:claim.recordingDurationSeconds}
}
/** Internal provider certification only: no public route, publication or
 * payment. Reserve two viewer-minutes per token attempt, including uncertain
 * results. This conservative issuance cap is not a provider billing cap. */
export async function issuePrivateReplayGrant(broadcastId:string,userId:string,c:Config,fetcher:typeof fetch=fetch){
 const limit=replayBudget(c)
 const initial=await db.$transaction(tx=>eligible(tx,broadcastId,userId,c.accountId),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
 const recording=await observePrivateRecording(c,initial.inputId,initial.recordingId,fetcher)
 if(!recording||recording.durationSeconds!==initial.recordingDurationSeconds)throw Error('Current recording evidence not confirmed.')
 const reserved=await db.$transaction(async tx=>{
  const current=await eligible(tx,broadcastId,userId,c.accountId)
  if(current.operationId!==initial.operationId||current.inputId!==initial.inputId||current.recordingId!==initial.recordingId||current.recordingVerifiedAt?.getTime()!==initial.recordingVerifiedAt?.getTime()||current.recordingDurationSeconds!==initial.recordingDurationSeconds)throw Error('Replay claim changed.')
  const sum=await tx.streamProviderClaim.aggregate({where:{accountId:c.accountId},_sum:{replayReservedViewerMinutes:true}})
  const used=sum._sum.replayReservedViewerMinutes??0
  if(!Number.isSafeInteger(used)||used<0||used>limit-2||current.replayReservedViewerMinutes<0)throw Error('Replay reservation limit reached.')
  const changed=await tx.streamProviderClaim.updateMany({where:{broadcastId,operationId:current.operationId,state:'STOPPED',updatedAt:current.updatedAt,replayReservedViewerMinutes:current.replayReservedViewerMinutes},data:{replayReservedViewerMinutes:{increment:2}}})
  if(changed.count!==1)throw Error('Replay reservation changed.')
  return current
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
 const now=new Date(),grant=await mintPrivatePlayback(c,reserved.recordingId,new Date(now.getTime()+120000),now,fetcher)
 if(!grant)throw Error('Provider replay grant not confirmed. Reservation retained.')
 // Never disclose a token after access changes during the external request.
 const final=await db.$transaction(tx=>eligible(tx,broadcastId,userId,c.accountId),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
 if(final.operationId!==reserved.operationId||final.inputId!==reserved.inputId||final.recordingId!==reserved.recordingId||final.recordingVerifiedAt?.getTime()!==reserved.recordingVerifiedAt?.getTime()||final.recordingDurationSeconds!==reserved.recordingDurationSeconds||Date.parse(grant.expiresAt)<=Date.now())throw Error('Replay access changed. Reservation retained.')
 return {token:grant.token,expiresAt:grant.expiresAt,delivery:'PROVIDER_CERTIFICATION' as const}
}
