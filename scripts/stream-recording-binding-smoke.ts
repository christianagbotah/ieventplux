/** Isolated database and fake provider only. No production data or media. */
import {db} from '../src/lib/db'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {inputClaimTag} from '../src/server/cloudflare-stream-input'
import {bindVerifiedStreamRecording} from '../src/server/services/stream-recording'
import {issuePrivateReplayGrant} from '../src/server/services/stream-replay-grant'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw Error('Unexpected test database.')
const accountId='a'.repeat(32),inputId='b'.repeat(32),recordingId='c'.repeat(32),c={accountId,apiToken:'synthetic_mock_token_only',certificationEnabled:true}
function check(v:unknown,label:string){if(!v)throw Error(label)}
async function rejects(fn:()=>Promise<unknown>,label:string){let failed=false;try{await fn()}catch{failed=true}check(failed,label)}
async function main(){
 const org=await db.organization.findUniqueOrThrow({where:{slug:'lightworld-chapel'},select:{id:true,ownerId:true}})
 const event=await db.event.create({data:{orgId:org.id,title:'Recording certification fixture',slug:'recording-ci-'+randomUUID(),description:'Disposable recording evidence test.',categorySlug:'community',visibility:'PUBLIC',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
 const flags={CF_STREAM_ACCOUNT_ID:accountId,IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_RECORDING_BIND_ENABLED:'yes',IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES:'6',IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED:'no',IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID:'',IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID:''}
 const previous=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]))
 let broadcastId=''
 try{
  const b=await db.liveBroadcast.create({data:{eventId:event.id,title:'Recording fixture',status:'ENDED',recordingStatus:'PROCESSING'}});broadcastId=b.id
  const claim=await db.streamProviderClaim.create({data:{broadcastId:b.id,accountId,operationId:randomUUID(),ownerId:org.ownerId,inputId,state:'STOPPED',reservedMinutes:10,reservedViewerMinutes:500,stopRequestedAt:new Date()}})
  Object.assign(process.env,flags)
  let calls=0,connected=false,privateRecording=true,foreign=false,race=false
  const fetcher=(async(url:string,init:RequestInit)=>{
   check(init.method==='GET'&&init.redirect==='error','read-only fixed provider observation')
   calls++
   if(url.endsWith('/live_inputs/'+inputId)){
    if(race&&calls===3)await db.streamProviderClaim.update({where:{broadcastId:b.id},data:{updatedAt:new Date(claim.updatedAt.getTime()+1000)}})
    return Response.json({success:true,errors:[],result:{uid:inputId,enabled:false,status:connected?'connected':'client_disconnect',meta:{ieventpluxClaim:inputClaimTag(claim)},recording:{mode:'automatic',requireSignedURLs:true}}})
   }
   check(url.endsWith('/stream/'+recordingId),'exact selected recording')
   return Response.json({success:true,errors:[],result:{uid:recordingId,liveInput:foreign?'d'.repeat(32):inputId,requireSignedURLs:privateRecording,readyToStream:true,status:{state:'ready'},duration:90}})
  }) as unknown as typeof fetch
  const run=()=>bindVerifiedStreamRecording(b.id,recordingId,c,fetcher)
  process.env.IEVENTPLUX_STREAM_RECORDING_BIND_ENABLED='no'
  await rejects(run,'disabled certification refused');check(calls===0,'no disabled read')
  process.env.IEVENTPLUX_STREAM_RECORDING_BIND_ENABLED='yes'
  connected=true;await rejects(run,'connected input refused');connected=false
  privateRecording=false;await rejects(run,'public recording refused');privateRecording=true
  foreign=true;await rejects(run,'foreign input refused');foreign=false
  calls=0;race=true;await rejects(run,'stale claim refused');race=false
  check((await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})).recordingId===null,'failed evidence not persisted')
  await db.liveBroadcast.update({where:{id:b.id},data:{status:'SCHEDULED',accessPolicy:'FREE'}})
  await db.streamProviderClaim.update({where:{broadcastId:b.id},data:{startRequestedAt:new Date(Date.now()-240000),startDeadlineAt:new Date(Date.now()-60000)}})
  calls=0
  await rejects(()=>bindVerifiedStreamRecording(b.id,recordingId,c,fetcher,org.ownerId),'private recording binding requires operator scope')
  process.env.IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED='yes'
  process.env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID=b.id
  process.env.IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID=org.ownerId
  await rejects(()=>bindVerifiedStreamRecording(b.id,recordingId,c,fetcher,'foreign-owner'),'foreign owner cannot bind recording')
  check(calls===0,'unscoped recording binding has no provider reads')
  check((await bindVerifiedStreamRecording(b.id,recordingId,c,fetcher,org.ownerId)).state==='RECORDING_VERIFIED'&&calls===3,'scoped recording verified between exact shutdown reads')
  process.env.IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED='no'
  await db.liveBroadcast.update({where:{id:b.id},data:{status:'ENDED'}})
  const saved=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})
  check(saved.recordingId===recordingId&&saved.recordingDurationSeconds===90&&!!saved.recordingVerifiedAt&&saved.reservedMinutes===10&&saved.reservedViewerMinutes===500,'private evidence saved without budget release')
  const unchanged=await db.liveBroadcast.findUniqueOrThrow({where:{id:b.id}})
  check(unchanged.recordingStatus==='PROCESSING'&&unchanged.recordingUrl===null,'no public playback activation')
  calls=0;await rejects(run,'existing recording cannot be overwritten');check(calls===0,'no repeat provider read')
  console.log('STREAM_RECORDING_BINDING_DB_PASS')
  const viewer=await db.user.findFirstOrThrow({where:{status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}},select:{id:true}})
  await db.liveBroadcast.update({where:{id:b.id},data:{accessPolicy:'FREE'}})
  let minted=0,uncertain=false
  const replayFetcher=(async(url:string,init:RequestInit)=>{
   if(url.endsWith('/stream/'+recordingId+'/token')){
    minted++;check(init.method==='POST','exact recording token request')
    if(uncertain)return new Response('',{status:503})
    const exp=JSON.parse(init.body as string).exp
    return Response.json({success:true,errors:[],result:{token:'e30.'+Buffer.from(JSON.stringify({sub:recordingId,exp})).toString('base64url')+'.fixture'}})
   }
   return fetcher(url,init)
  }) as unknown as typeof fetch
  const grant=()=>issuePrivateReplayGrant(b.id,viewer.id,c,replayFetcher)
  process.env.IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED='no'
  await rejects(grant,'disabled replay refused');check(minted===0,'no disabled mint')
  process.env.IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED='yes'
  await db.liveBroadcast.update({where:{id:b.id},data:{accessPolicy:'PAID'}})
  await rejects(grant,'paid replay not certified');check(minted===0,'no paid mint')
  await db.liveBroadcast.update({where:{id:b.id},data:{accessPolicy:'FREE'}})
  await db.liveBroadcast.update({where:{id:b.id},data:{status:'SCHEDULED'}})
  await db.streamProviderClaim.update({where:{broadcastId:b.id},data:{startRequestedAt:new Date(Date.now()-240000),startDeadlineAt:new Date(Date.now()-60000)}})
  const ownerGrant=()=>issuePrivateReplayGrant(b.id,org.ownerId,c,replayFetcher)
  await rejects(ownerGrant,'scheduled replay requires explicit operator scope')
  process.env.IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED='yes'
  process.env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID=b.id
  process.env.IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID=org.ownerId
  await rejects(()=>issuePrivateReplayGrant(b.id,'foreign-owner',c,replayFetcher),'foreign owner cannot replay a private test')
  check(minted===0,'unscoped private tests never mint a token')
  check((await ownerGrant()).delivery==='PROVIDER_CERTIFICATION'&&minted===1,'stopped scheduled private test can be replayed by its owner')
  check((await db.liveBroadcast.findUniqueOrThrow({where:{id:b.id}})).status==='SCHEDULED','private replay preserves public schedule')
  await db.liveBroadcast.update({where:{id:b.id},data:{status:'ENDED'}})
  check((await grant()).delivery==='PROVIDER_CERTIFICATION'&&minted===2,'verified private replay token issued')
  uncertain=true;await rejects(grant,'uncertain provider result denied')
  check((await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})).replayReservedViewerMinutes===6,'uncertain token retains reservation')
  await rejects(grant,'replay budget exhausted');check(minted===3,'exhausted budget prevents further mint')
  check((await db.liveBroadcast.findUniqueOrThrow({where:{id:b.id}})).recordingStatus==='PROCESSING','private test grant does not publish replay')
  console.log('STREAM_REPLAY_GRANT_DB_PASS')
  // The separate HTTP process retains its disabled provider configuration.
  const base=(process.env.SMOKE_BASE_URL??'http://localhost:3000/api/v1').replace(/\/$/,'')
  const route=base+'/broadcasts/'+b.id+'/replay-certification'
  const authToken=randomBytes(24).toString('hex')
  const session=await db.session.create({data:{userId:org.ownerId,tokenHash:createHash('sha256').update(authToken).digest('hex'),expiresAt:new Date(Date.now()+120000)}})
  try{
   const headers={Cookie:'ievx_session='+authToken,'Content-Type':'application/json'}
   check((await fetch(route)).status===401,'anonymous private certification denied')
   const disabled=await fetch(route+'?expectedUserId='+encodeURIComponent(org.ownerId),{headers})
   check(disabled.status===200&&(await disabled.json()).available===false&&disabled.headers.get('cache-control')?.includes('no-store'),'private certification is disabled by default')
   check((await fetch(route+'?expectedUserId=other-account',{headers})).status===409,'stale status account rejected')
   check((await fetch(route,{method:'POST',headers,body:JSON.stringify({expectedUserId:'other-account'})})).status===409,'stale grant account rejected')
   check((await fetch(route,{method:'POST',headers,body:JSON.stringify({expectedUserId:org.ownerId})})).status===404,'disabled route cannot issue provider playback')
   const recordingRoute=base+'/broadcasts/'+b.id+'/recording-certification'
   const recordingStatus=await fetch(recordingRoute+'?expectedUserId='+encodeURIComponent(org.ownerId),{headers})
   check(recordingStatus.status===200&&(await recordingStatus.json()).available===false&&recordingStatus.headers.get('cache-control')?.includes('no-store'),'private recording disabled by default')
   const post=(body:unknown)=>fetch(recordingRoute,{method:'POST',headers,body:JSON.stringify(body)})
   check((await post({expectedUserId:org.ownerId,acknowledgePrivateTest:true})).status===401,'recording verification requires recent password')
   await db.session.update({where:{id:session.id},data:{elevatedAt:new Date()}})
   check((await post({expectedUserId:'other',acknowledgePrivateTest:true})).status===409,'recording owner fence')
   check((await post({expectedUserId:org.ownerId})).status===400,'recording explicit acknowledgement')
   check((await post({expectedUserId:org.ownerId,acknowledgePrivateTest:true})).status===404,'disabled recording route cannot contact provider')
   console.log('PRIVATE_REPLAY_CERTIFICATION_HTTP_PASS')
  }finally{await db.session.delete({where:{id:session.id}})}

 }finally{
  for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}
  if(broadcastId)await db.streamProviderClaim.deleteMany({where:{broadcastId}})
  await db.event.delete({where:{id:event.id}})
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Recording binding failed');process.exitCode=1}).finally(()=>db.$disconnect())
