import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,requireUser,requireElevated,readJson,rateLimit} from '@/server/api'
import {streamConfigValid} from '@/server/cloudflare-stream-readiness'
import {privateRecordingScope,privateRecordingEligible} from '@/server/private-recording-completion-policy'
import {bindVerifiedStreamRecording} from '@/server/services/stream-recording'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}
type Context={params:Promise<{id:string}>}
function config(id:string,userId:string){
 const accountId=process.env.CF_STREAM_ACCOUNT_ID,apiToken=process.env.CF_STREAM_API_TOKEN,recordingId=process.env.IEVENTPLUX_STREAM_CERTIFICATION_RECORDING_ID
 if(!privateRecordingScope(process.env,id,userId)||process.env.IEVENTPLUX_STREAM_RECORDING_BIND_ENABLED!=='yes'||!accountId||!apiToken||!streamConfigValid({accountId,apiToken}))return null
 return {accountId,apiToken,certificationEnabled:true,recordingId:recordingId&&/^[a-f0-9]{32}$/.test(recordingId)?recordingId:null}
}
async function status(id:string,userId:string,c:NonNullable<ReturnType<typeof config>>){
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId:id},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
 if(!row||row.accountId!==c.accountId||!privateRecordingEligible(row,userId))return null
 const verified=!!row.recordingId&&!!row.recordingVerifiedAt&&!!row.recordingDurationSeconds&&row.recordingDurationSeconds>0
 const empty=row.recordingId===null&&row.recordingVerifiedAt===null&&row.recordingDurationSeconds===null
 return {available:true as const,state:verified?'RECORDING_VERIFIED':empty?'AWAITING_RECORDING':'RECONCILIATION_REQUIRED',canVerify:empty&&!!c.recordingId}
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),id=(await ctx.params).id
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Account changed. Refresh studio.')
 await rateLimit(req,'private-recording-status',30,60000)
 const c=config(id,user.id)
 return jsonOk(c&&user.emailVerifiedAt?await status(id,user.id,c)??{available:false}:{available:false},{headers})
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireElevated(),id=(await ctx.params).id,body=await readJson<Record<string,unknown>>(req)
 if(body?.expectedUserId!==user.id)throw errors.conflict('Account changed. Refresh studio.')
 if(body.acknowledgePrivateTest!==true)throw errors.badRequest('Private recording verification acknowledgement required.')
 await rateLimit(req,'private-recording-bind-'+user.id,3,60000)
 const c=config(id,user.id)
 if(!c||!c.recordingId||!user.emailVerifiedAt)throw errors.notFound('Private recording certification unavailable.')
 const view=await status(id,user.id,c)
 if(!view?.canVerify)throw errors.conflict('Private recording requires independent review.')
 try{
  const result=await bindVerifiedStreamRecording(id,c.recordingId,c,fetch,user.id)
  if((await status(id,user.id,c))?.state!=='RECORDING_VERIFIED')throw Error('Recording scope changed.')
  return jsonOk({...result,publicReplayEnabled:false},{headers})
 }catch{throw errors.unavailable('PRIVATE_RECORDING_UNCONFIRMED','Private recording could not be confirmed. No public replay has been enabled.')}
})}
