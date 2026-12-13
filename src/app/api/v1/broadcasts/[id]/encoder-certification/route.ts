import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,requireUser,requireElevated,readJson,rateLimit} from '@/server/api'
import {privateEncoderScope,privateEncoderAction} from '@/server/private-encoder-policy'
import {mayRevealDisabledIngest} from '@/server/stream-owner-policy'
import {provisionOwnedStream} from '@/server/services/stream-provisioning'
import {revealOwnedDisabledIngest} from '@/server/services/stream-owner-credentials'
import {requireFreshStopWorker,requireExclusivePrivateStart} from '@/server/services/stream-stop-worker-receipt'

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}
type Context={params:Promise<{id:string}>}
async function status(id:string,owner:string,accountId:string){
 const b=await db.liveBroadcast.findUnique({where:{id},include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}})
 if(!b||b.status!=='SCHEDULED'||b.accessPolicy!=='FREE'||b.event.deletedAt||b.event.org.deletedAt||b.event.org.ownerId!==owner||b.event.org.status!=='ACTIVE'||!['PUBLISHED','LIVE'].includes(b.event.status))return null
 const row=await db.streamProviderClaim.findUnique({where:{broadcastId:id},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
 if(row&&(row.ownerId!==owner||row.accountId!==accountId))return null
 let ready=false
 try{await requireFreshStopWorker(accountId);await requireExclusivePrivateStart(accountId,id);ready=true}catch{/* no provider action */}
 return {available:true as const,state:!row?'UNPREPARED':row.state==='DISABLED'&&!row.stopRequestedAt?'DISABLED':'RECONCILIATION_REQUIRED',canProvision:!row&&ready,canReveal:!!row&&ready&&process.env.IEVENTPLUX_STREAM_INGEST_REVEAL_ENABLED==='yes'&&mayRevealDisabledIngest(row,owner,accountId)&&!row.startRequestedAt&&!row.startDeadlineAt}
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),id=(await ctx.params).id
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Account changed. Refresh studio.')
 await rateLimit(req,'private-encoder-status',40,60000)
 const c=privateEncoderScope(process.env,id,user.id)
 return jsonOk(c&&user.emailVerifiedAt?await status(id,user.id,c.accountId)??{available:false}:{available:false},{headers})
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireElevated(),id=(await ctx.params).id
 let action
 try{action=privateEncoderAction(await readJson(req),user.id)}catch{throw errors.badRequest('Confirm your account and private encoder action.')}
 await rateLimit(req,'private-encoder-'+user.id,3,60000)
 const c=privateEncoderScope(process.env,id,user.id)
 if(!c||!user.emailVerifiedAt)throw errors.notFound('Private encoder certification unavailable.')
 const view=await status(id,user.id,c.accountId)
 if(!view||(action==='PROVISION'?!view.canProvision:!view.canReveal))throw errors.conflict('Private encoder preparation requires review.')
 try{
  if(action==='PROVISION'){
   const result=await provisionOwnedStream(id,user.id,c,{minutes:3,privateCertification:true})
   return jsonOk({...result,publicBroadcastEnabled:false},{headers})
  }
  const credentials=await revealOwnedDisabledIngest(id,user.id,c)
  if(!(await status(id,user.id,c.accountId))?.canReveal||!await db.user.findFirst({where:{id:user.id,status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}},select:{id:true}}))throw Error('Owner scope changed.')
  return jsonOk({...credentials,publicBroadcastEnabled:false},{headers})
 }catch{throw errors.unavailable('PRIVATE_ENCODER_UNCONFIRMED','Private encoder action not confirmed. Refresh status; do not repeat uncertain provisioning.')}
})}
