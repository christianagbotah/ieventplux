import {db} from '../../lib/db'
import {observeBoundInput} from '../cloudflare-stream-input'
import {observePrivateRecording} from '../cloudflare-stream-media'
import {verifiedStreamStop} from '../stream-stop-policy'
import {streamConfigValid} from '../cloudflare-stream-readiness'
import {privateRecordingScope,privateRecordingEligible} from '../private-recording-completion-policy'
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}

/** Internal recording certification only. Select an exact recording after a
 * durable, independently verified stop. Never set public replay availability,
 * return media URLs, mint tokens, overwrite evidence or release reservations. */
export async function bindVerifiedStreamRecording(broadcastId:string,recordingId:string,c:Config,fetcher:typeof fetch=fetch,ownerId?:string){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_RECORDING_BIND_ENABLED!=='yes'||!c.certificationEnabled||!streamConfigValid(c)||c.accountId!==process.env.CF_STREAM_ACCOUNT_ID||!/^[a-f0-9]{32}$/.test(recordingId))throw Error('Recording certification is disabled or invalid.')
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
 if(ownerId&&(!row||!privateRecordingScope(process.env,broadcastId,ownerId)||!privateRecordingEligible(row,ownerId)))throw Error('Private recording owner scope changed.')
 if(!row||row.accountId!==c.accountId||row.state!=='STOPPED'||!row.inputId||!row.stopRequestedAt)throw Error('Verified stopped input required.')
 if(row.recordingId!==null||row.recordingDurationSeconds!==null||row.recordingVerifiedAt!==null)throw Error('Existing recording evidence requires independent review.')
 const bound={...row,inputId:row.inputId}
 const stopped=await observeBoundInput(c,bound,fetcher,false)
 if(!stopped.ok||!verifiedStreamStop(bound.inputId,stopped.evidence))throw Error('Input disconnection not confirmed.')
 const recording=await observePrivateRecording(c,bound.inputId,recordingId,fetcher)
 if(!recording)throw Error('Private recording not confirmed.')
 // Check disconnection again after the media read. No provider write or
 // automatic retry; a changed local claim prevents persisting stale evidence.
 const final=await observeBoundInput(c,bound,fetcher,false)
 if(!final.ok||!verifiedStreamStop(bound.inputId,final.evidence))throw Error('Input disconnection changed.')
 try{
  const changed=await db.streamProviderClaim.updateMany({where:{broadcastId,accountId:row.accountId,operationId:row.operationId,inputId:row.inputId,state:'STOPPED',stopRequestedAt:row.stopRequestedAt,updatedAt:row.updatedAt,recordingId:null,recordingDurationSeconds:null,recordingVerifiedAt:null,...(ownerId?{ownerId,startRequestedAt:row.startRequestedAt,startDeadlineAt:row.startDeadlineAt,broadcast:{status:'SCHEDULED',accessPolicy:'FREE',event:{status:{in:['PUBLISHED','LIVE']},deletedAt:null,org:{ownerId,status:'ACTIVE',deletedAt:null}}}}:{})},data:{recordingId:recording.recordingId,recordingDurationSeconds:recording.durationSeconds,recordingVerifiedAt:new Date()}})
  if(changed.count!==1)throw Error('Recording claim changed. Independent review required.')
 }catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code==='P2002')throw Error('Recording already bound to a claim. Independent review required.');throw e}
 return {state:'RECORDING_VERIFIED' as const}
}
