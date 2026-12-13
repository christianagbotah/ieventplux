import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,requireUser,readJson,rateLimit} from '@/server/api'
import {issuePrivateReplayGrant} from '@/server/services/stream-replay-grant'
import {streamConfigValid} from '@/server/cloudflare-stream-readiness'
import {privateRecordingScope,privateRecordingEligible} from '@/server/private-recording-completion-policy'
import {privateReplayUrls} from '../../../../../../../mobile/src/lib/private-replay-player'

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}
function config(){
 const accountId=process.env.CF_STREAM_ACCOUNT_ID,apiToken=process.env.CF_STREAM_API_TOKEN,host=process.env.CF_STREAM_PLAYER_HOST
 if(process.env.IEVENTPLUX_STREAM_REPLAY_PLAYER_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||!accountId||!apiToken||!host||!streamConfigValid({accountId,apiToken}))return null
 try{privateReplayUrls(host,'fixture.fixture.fixture')}catch{return null}
 return {accountId,apiToken,host,certificationEnabled:true}
}
async function eligible(id:string,userId:string,accountId:string){
 const row=await db.streamProviderClaim.findFirst({where:{broadcastId:id,accountId,state:'STOPPED',stopRequestedAt:{not:null},inputId:{not:null},recordingId:{not:null},recordingVerifiedAt:{not:null},recordingDurationSeconds:{gt:0},broadcast:{accessPolicy:'FREE',event:{status:{in:['PUBLISHED','LIVE','ENDED']},deletedAt:null,org:{ownerId:userId,status:'ACTIVE',deletedAt:null}}}},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
 return !!row&&(row.broadcast.status==='ENDED'||(privateRecordingScope(process.env,id,userId)&&privateRecordingEligible(row,userId)))
}
type Context={params:Promise<{id:string}>}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),c=config(),id=(await ctx.params).id
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Your account changed. Refresh the viewer.')
 await rateLimit(req,'replay-certification-status',30,60000)
 return jsonOk({available:!!c&&!!user.emailVerifiedAt&&await eligible(id,user.id,c.accountId)}, {headers})
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),id=(await ctx.params).id,body=await readJson<Record<string,unknown>>(req)
 if(body?.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the viewer.')
 await rateLimit(req,'replay-certification-'+user.id,6,60000)
 const c=config()
 if(!c||!user.emailVerifiedAt||!await eligible(id,user.id,c.accountId))throw errors.notFound('Private replay certification unavailable.')
 try{
  const grant=await issuePrivateReplayGrant(id,user.id,c)
  if(!await eligible(id,user.id,c.accountId))throw Error('Organizer changed.')
  return jsonOk({delivery:'PRIVATE_CERTIFICATION',expiresAt:grant.expiresAt,...privateReplayUrls(c.host,grant.token)},{headers})
 }catch{throw errors.unavailable('REPLAY_CERTIFICATION_UNAVAILABLE','Private replay could not be verified. No public replay has been enabled.')}
})}
