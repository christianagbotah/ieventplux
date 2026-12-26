/** Isolated PostgreSQL and synthetic provider only. Never run against live media. */
import {db} from '../src/lib/db'
import {privateEncoderPrepareBody} from '../mobile/src/lib/private-encoder-preparation'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {inputClaimTag} from '../src/server/cloudflare-stream-input'
import {startPrivateStreamCertification} from '../src/server/services/stream-private-start'
import {provisionOwnedStream} from '../src/server/services/stream-provisioning'
import {runStreamStopTick} from '../src/server/services/stream-stop-worker'
import {recordStopWorkerReceipt,freshStopWorkerReceipt} from '../src/server/services/stream-stop-worker-receipt'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw Error('Unexpected test database.')
function check(v:unknown,label:string){if(!v)throw Error(label)}
async function rejects(f:()=>Promise<unknown>,label:string){let rejected=false;try{await f()}catch{rejected=true}check(rejected,label)}
async function main(){
 const org=await db.organization.findUniqueOrThrow({where:{slug:'lightworld-chapel'},select:{id:true,ownerId:true}})
 const event=await db.event.create({data:{orgId:org.id,title:'Private start fixture',slug:'private-start-'+randomUUID(),description:'Disposable synthetic provider test.',categorySlug:'community',visibility:'PUBLIC',status:'PUBLISHED',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
 const c={accountId:'e'.repeat(32),apiToken:'synthetic_mock_token_only',certificationEnabled:true}
 const flags={CF_STREAM_ACCOUNT_ID:c.accountId,CF_STREAM_API_TOKEN:c.apiToken,IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_STOP_WORKER_ENABLED:'yes',IEVENTPLUX_STREAM_START_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_ENCODER_PREPARATION_ENABLED:'yes',IEVENTPLUX_STREAM_MAX_RESERVED_MINUTES:'6',IEVENTPLUX_STREAM_MAX_RESERVED_VIEWER_MINUTES:'300',IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID:'',IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID:org.ownerId}
 const previous=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]))
 const ids:string[]=[]
 try{
  Object.assign(process.env,flags)
  for(const ambiguous of [false,true]){
   const b=await db.liveBroadcast.create({data:{eventId:event.id,title:'Private test',status:'SCHEDULED',accessPolicy:'FREE',viewerCapacity:50}})
   ids.push(b.id)
   // Exercise HTTP policy once; both synthetic provider cases below remain independent.
   // Repeated HTTP checks would exhaust the real three-request rate limit.
   if(!ambiguous){
   const authToken=randomBytes(24).toString('hex')
   const session=await db.session.create({data:{userId:org.ownerId,tokenHash:createHash('sha256').update(authToken).digest('hex'),expiresAt:new Date(Date.now()+120000)}})
   try{
    const route='http://127.0.0.1:3000/api/v1/broadcasts/'+b.id+'/start-certification'
    const headers={Cookie:'ievx_session='+authToken,'Content-Type':'application/json'}
    const post=(body:unknown)=>fetch(route,{method:'POST',headers,body:JSON.stringify(body)})
    check((await fetch(route)).status===401,'anonymous certification status denied')
    const view=await fetch(route+'?expectedUserId='+encodeURIComponent(org.ownerId),{headers})
    check(view.status===200&&(await view.json()).available===false&&view.headers.get('cache-control')?.includes('no-store'),'default status disabled and private')
    check((await post({expectedUserId:org.ownerId,acknowledgePrivateTest:true})).status===401,'recent password confirmation required')
    await db.session.update({where:{id:session.id},data:{elevatedAt:new Date()}})
    check((await post({expectedUserId:'other',acknowledgePrivateTest:true})).status===409,'stale start account rejected')
    check((await post({expectedUserId:org.ownerId})).status===400,'explicit acknowledgement required')
    check((await post({expectedUserId:org.ownerId,acknowledgePrivateTest:true})).status===404,'disabled configuration cannot contact provider')
    const encoderRoute=route.replace('/start-certification','/encoder-certification')
    const encoderUrl=(owner:string)=>encoderRoute+'?expectedUserId='+encodeURIComponent(owner)
    const encoderView=await fetch(encoderUrl(org.ownerId),{headers})
    check(encoderView.status===200&&(await encoderView.json()).available===false&&encoderView.headers.get('cache-control')?.includes('no-store'),'encoder preparation disabled by default')
    check((await fetch(encoderUrl('other'),{headers})).status===409,'native encoder status is fenced to its expected account')
    const nativeBody=privateEncoderPrepareBody(org.ownerId)
    for(const body of [nativeBody,{...nativeBody,action:'REVEAL'}]){
     const response=await fetch(encoderRoute,{method:'POST',headers,body:JSON.stringify(body)})
     check(response.status===404,'disabled encoder '+body.action+' cannot contact provider; status='+response.status)
    }
   }finally{await db.session.delete({where:{id:session.id}})}
   }

   process.env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID=b.id
   const inputId=(ambiguous?'d':'f').repeat(32)
   let preparationCalls=0
   const prepareFetcher=(async(target:string,init:RequestInit)=>{
    preparationCalls++
    const saved=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})
    check(saved.state==='CLAIMED'&&saved.reservedMinutes===3&&saved.reservedViewerMinutes===150,'reservation before provider provisioning')
    if(init.method==='POST'){check(target.endsWith('/live_inputs')&&JSON.parse(init.body as string).enabled===false,'only disabled private input provisioned')}
    else check(init.method==='GET'&&target.endsWith('/live_inputs/'+inputId),'independent exact input read')
    return Response.json({success:true,errors:[],result:{uid:inputId,enabled:false,status:'client_disconnect',meta:{ieventpluxClaim:inputClaimTag(saved)},recording:{mode:'automatic',requireSignedURLs:true}}})
   }) as unknown as typeof fetch
   const prepare=()=>provisionOwnedStream(b.id,org.ownerId,c,{minutes:3,privateCertification:true},prepareFetcher)
   await db.streamStopWorkerReceipt.deleteMany({where:{accountId:c.accountId}})
   await rejects(prepare,'no preparation without fresh worker receipt')
   check(preparationCalls===0,'no provider calls before worker proof')
   await recordStopWorkerReceipt(c.accountId,true)
   await rejects(()=>provisionOwnedStream(b.id,'foreign-owner',c,{minutes:3,privateCertification:true},prepareFetcher),'foreign preparation denied')
   check((await prepare()).state==='DISABLED'&&preparationCalls===2,'private preparation independently confirmed')
   await rejects(prepare,'duplicate preparation denied')
   check(preparationCalls===2,'no repeated provider provisioning')
   const claim=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})
   let enabled=false,writes=0,reads=0
   const fetcher=(async(url:string,init:RequestInit)=>{
    check(url.endsWith('/live_inputs/'+claim.inputId)&&init.redirect==='error','exact private provider target')
    if(init.method==='PUT'){
     writes++
     const saved=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})
     check(!!saved.startDeadlineAt&&!!saved.startRequestedAt,'deadline persisted before provider write')
     enabled=JSON.parse(init.body as string).enabled
     if(enabled&&ambiguous)return new Response('',{status:503})
    }else{check(init.method==='GET','expected provider read');reads++}
    return Response.json({success:true,errors:[],result:{uid:claim.inputId,enabled,status:'client_disconnect',meta:{ieventpluxClaim:inputClaimTag(claim)},recording:{mode:'automatic',requireSignedURLs:true}}})
   }) as unknown as typeof fetch
   const start=()=>startPrivateStreamCertification(b.id,org.ownerId,3,c,fetcher)
   process.env.IEVENTPLUX_STREAM_STOP_WORKER_ENABLED='no'
   await rejects(start,'no start without stop worker configured');check(reads===0&&writes===0,'disabled path has no provider calls')
   process.env.IEVENTPLUX_STREAM_STOP_WORKER_ENABLED='yes'
   await db.streamStopWorkerReceipt.deleteMany({where:{accountId:c.accountId}})
   await rejects(start,'missing worker receipt prevents start')
   await recordStopWorkerReceipt(c.accountId,false)
   await rejects(start,'unhealthy worker receipt prevents start')
   await recordStopWorkerReceipt(c.accountId,true)
   await db.streamStopWorkerReceipt.update({where:{accountId:c.accountId},data:{observedAt:new Date(Date.now()-61000)}})
   await rejects(start,'stale worker receipt prevents start')
   await db.streamStopWorkerReceipt.update({where:{accountId:c.accountId},data:{observedAt:new Date(Date.now()+10000)}})
   await rejects(start,'future worker receipt prevents start')
   check(writes===0&&reads===0,'invalid receipts cannot contact provider')
   await recordStopWorkerReceipt(c.accountId,true)
   check(freshStopWorkerReceipt(await db.streamStopWorkerReceipt.findUnique({where:{accountId:c.accountId}})),'fresh worker receipt accepted')
   await rejects(()=>startPrivateStreamCertification(b.id,'foreign-owner',3,c,fetcher),'foreign owner rejected')
   const result=await start()
   check(result.state===(ambiguous?'STOP_PENDING':'INPUT_ENABLED')&&writes===1,'one bounded provider enable')
   await rejects(start,'duplicate start rejected')
   check(writes===1,'no repeated enable')
   await db.streamProviderClaim.update({where:{broadcastId:b.id},data:{startDeadlineAt:new Date(Date.now()-1000),updatedAt:new Date(Date.now()-180000)}})
   const stopped=await runStreamStopTick(fetcher)
   check(stopped.attempted===1&&stopped.stopped===1&&writes===2&&!enabled,'deadline or uncertain start shuts down independently')
   const saved=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:b.id}})
   check(saved.state==='STOPPED'&&saved.reservedMinutes===3&&saved.reservedViewerMinutes===150,'verified shutdown preserves reservations')
   check((await db.liveBroadcast.findUniqueOrThrow({where:{id:b.id}})).status==='SCHEDULED','private certification never publishes live status')
  }
  console.log('PRIVATE_STREAM_START_DB_PASS')
 }finally{
  for(const [k,v] of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v}
  await db.streamStopWorkerReceipt.deleteMany({where:{accountId:c.accountId}})
  await db.streamProviderClaim.deleteMany({where:{broadcastId:{in:ids}}})
  await db.event.delete({where:{id:event.id}})
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Private start failed');process.exitCode=1}).finally(()=>db.$disconnect())
