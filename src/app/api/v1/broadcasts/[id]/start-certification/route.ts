import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,requireUser,requireElevated,readJson,rateLimit} from '@/server/api'
import {configuredStopWorker} from '@/server/stream-stop-policy'
import {mayRevealDisabledIngest} from '@/server/stream-owner-policy'
import {startPrivateStreamCertification} from '@/server/services/stream-private-start'
import {requireFreshStopWorker,requireExclusivePrivateStart} from '@/server/services/stream-stop-worker-receipt'

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}
type Context={params:Promise<{id:string}>}
function configuration(id:string,owner:string){
 if(process.env.IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_START_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID!==id||process.env.IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID!==owner)return null
 return configuredStopWorker(process.env)
}
async function status(id:string,owner:string,accountId:string){
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId:id},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
 if(!row||row.accountId!==accountId||row.ownerId!==owner||row.broadcast.event.org.ownerId!==owner||row.broadcast.event.org.deletedAt||row.broadcast.event.deletedAt)return null
 const state=row.state==='STOPPED'?'STOPPED':row.stopRequestedAt||row.state==='STOP_BOUND'?'STOP_PENDING':row.state==='START_PENDING'?'START_PENDING':row.state==='ENABLED'?'INPUT_ENABLED':row.state==='DISABLED'?'DISABLED':'RECONCILIATION_REQUIRED'
 let canStart=false
 if(state==='DISABLED'&&row.broadcast.accessPolicy==='FREE'&&mayRevealDisabledIngest(row,owner,accountId)&&!row.startRequestedAt&&!row.startDeadlineAt&&row.reservedMinutes>=3&&row.reservedViewerMinutes>=row.broadcast.viewerCapacity*3){
  try{await requireFreshStopWorker(accountId);await requireExclusivePrivateStart(accountId,id);canStart=true}catch{/* disabled until independent worker evidence is available */}
 }
 return {available:true as const,state,canStart,deadline:state==='INPUT_ENABLED'||state==='START_PENDING'?row.startDeadlineAt?.toISOString()??null:null}
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),id=(await ctx.params).id
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Account changed. Refresh studio.')
 await rateLimit(req,'private-stream-studio-status',40,60000)
 const config=configuration(id,user.id)
 const view=config&&user.emailVerifiedAt?await status(id,user.id,config.accountId):null
 return jsonOk(view??{available:false},{headers})
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireElevated(),id=(await ctx.params).id,body=await readJson<Record<string,unknown>>(req)
 if(body?.expectedUserId!==user.id)throw errors.conflict('Account changed. Refresh studio.')
 if(body.acknowledgePrivateTest!==true)throw errors.badRequest('Explicit private test acknowledgement required.')
 await rateLimit(req,'private-stream-studio-start-'+user.id,3,60000)
 const config=configuration(id,user.id)
 if(!config||!user.emailVerifiedAt)throw errors.notFound('Private stream certification unavailable.')
 const view=await status(id,user.id,config.accountId)
 if(!view?.canStart)throw errors.conflict('Private start not available. Refresh status; do not retry uncertain starts.')
 try{
  const result=await startPrivateStreamCertification(id,user.id,3,config)
  return jsonOk({...result,publicBroadcastEnabled:false},{headers})
 }catch{throw errors.unavailable('PRIVATE_STREAM_START_UNCONFIRMED','Private start not confirmed. Check studio status and request stop if needed.')}
})}
