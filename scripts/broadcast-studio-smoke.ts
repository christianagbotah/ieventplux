/** Disposable local CI only. Never publishes actual media or contacts real viewers. */
import {randomBytes,createHash,randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {env} from '../src/server/env'
import {reconcilePendingStreamStop} from '../src/server/services/stream-stop'
import {runStreamStopTick} from '../src/server/services/stream-stop-worker'
import {inputClaimTag} from '../src/server/cloudflare-stream-input'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production'||env.videoProvider!=='simulator')throw Error('Isolated simulator CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw Error('Unexpected test database.')
const base=(process.env.SMOKE_BASE_URL??'http://localhost:3000/api/v1').replace(/\/$/,'')
const sessions:string[]=[]
async function actor(email:string){
 const user=await db.user.findUniqueOrThrow({where:{email},select:{id:true}})
 const token=randomBytes(24).toString('hex')
 const row=await db.session.create({data:{userId:user.id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+600000)}})
 sessions.push(row.id)
 return {id:user.id,cookie:'ievx_session='+token}
}
function check(v:unknown,label:string){if(!v)throw Error(label);console.log('PASS '+label)}
async function main(){
 const org=await db.organization.findUniqueOrThrow({where:{slug:'lightworld-chapel'},select:{id:true}})
 let eventId=''
 const fixtureIds:string[]=[]
 try{
  const owner=await actor('pastor@lightworld.dev'),visitor=await actor('ama@example.dev')
  const event=await db.event.create({data:{orgId:org.id,title:'Synthetic studio fixture',slug:'ci-studio-'+randomUUID(),description:'Disposable simulator acceptance only.',categorySlug:'community',visibility:'INVITE_ONLY',status:'DRAFT',startsAt:new Date(Date.now()+3600000),endsAt:new Date(Date.now()+7200000)}})
  eventId=event.id
  const call=async(path:string,actor:typeof owner,input:object)=>{
   const r=await fetch(base+'/broadcasts'+path,{method:'POST',headers:{Cookie:actor.cookie,'Content-Type':'application/json','x-forwarded-for':'192.0.2.111'},body:JSON.stringify(input)})
   return {status:r.status,data:await r.json(),headers:r.headers}
  }
  const body={expectedUserId:owner.id,eventId,title:'Synthetic studio fixture',accessPolicy:'FREE',viewerCapacity:50}
  check((await call('',visitor,{...body,expectedUserId:visitor.id})).status===403,'unrelated attendee cannot schedule broadcast')
  check((await call('',owner,{...body,expectedUserId:visitor.id})).status===409,'stale studio account cannot schedule')
  check((await call('',owner,{...body,viewerCapacity:50.5})).status===400,'fractional capacity rejected')
  check((await call('',owner,{...body,accessPolicy:'PAID',priceMinor:100,replayPriceMinor:0})).status===400,'unsupported zero paid replay override rejected')
  const created=await call('',owner,body)
  check(created.status===200&&created.data.broadcast.eventId===eventId&&created.data.broadcast.status==='SCHEDULED','private synthetic draft schedule recorded')
  const id=created.data.broadcast.id as string;fixtureIds.push(id)
  const action=(name:string,actor=owner,expected=actor.id)=>call('/'+id+'/'+name,actor,{expectedUserId:expected})
  check((await action('start')).status===409,'draft event cannot start a session')
  await db.event.update({where:{id:eventId},data:{status:'PUBLISHED'}})
  check((await action('start',owner,visitor.id)).status===409,'stale studio account cannot start')
  check((await action('start',visitor)).status===403,'unrelated account cannot start')
  const startRace=await Promise.all([action('start'),action('start')])
  check(startRace.filter(r=>r.status===200).length===1&&startRace.filter(r=>r.status===409).length===1,'concurrent synthetic start has one winner')
  const started=startRace.find(r=>r.status===200)!
  check(started.data.id===id&&started.data.status==='LIVE'&&started.data.simulated===true&&started.headers.get('cache-control')?.includes('no-store'),'exact private simulated start acknowledgement')
  check((await db.event.findUniqueOrThrow({where:{id:eventId}})).status==='PUBLISHED','preview does not change event lifecycle')
  check(await db.notification.count({where:{link:'#/broadcast/'+id}})===0,'preview does not send public live alerts')
  // Exercise the actual HTTP admission path with an isolated capacity of one.
  // This deliberately uses a direct fixture value below the public minimum.
  await db.event.update({where:{id:eventId},data:{visibility:'PUBLIC'}})
  await db.liveBroadcast.update({where:{id},data:{viewerCapacity:1}})
  const seatRace=await Promise.all([action('play',owner),action('play',visitor)])
  check(seatRace.filter(r=>r.status===200).length===1&&seatRace.filter(r=>r.status===409).length===1,'concurrent distinct viewers cannot exceed the final available seat')
  const winner=seatRace[0].status===200?owner:visitor
  const loser=winner.id===owner.id?visitor:owner
  check((await action('play',winner)).status===200,'existing viewer can refresh its seat')
  check((await action('play',loser)).status===409,'different viewer cannot take an occupied seat')
  const active=await db.playbackSession.findMany({where:{broadcastId:id,revokedAt:null,expiresAt:{gt:new Date()}},select:{userId:true},distinct:['userId']})
  check(active.length===1&&active[0].userId===winner.id,'persisted active viewers remain within capacity')
  console.log('BROADCAST_LAST_SEAT_HTTP_PASS')
  // An expired heartbeat window frees the seat even when its token remains
  // unexpired. The old viewer must not steal the replacement viewer's seat.
  const winningToken=seatRace.find(r=>r.status===200)!.data.playbackToken
  check(typeof winningToken==='string','initial viewer received a playback token')
  await db.playbackSession.updateMany({where:{broadcastId:id,userId:winner.id},data:{lastHeartbeatAt:new Date(Date.now()-180000)}})
  const replacement=await action('play',loser)
  check(replacement.status===200,'a stale seat is available to a replacement viewer')
  const staleHeartbeat=await call('/'+id+'/heartbeat',winner,{expectedUserId:winner.id,token:winningToken})
  check(staleHeartbeat.status===403,'stale token cannot reclaim an occupied seat through heartbeat')
  const staleVerify=await call('/'+id+'/verify',winner,{expectedUserId:winner.id,token:winningToken})
  check(staleVerify.status===403,'stale token cannot bypass admission through verify')
  const replacementHeartbeat=await call('/'+id+'/heartbeat',loser,{expectedUserId:loser.id,token:replacement.data.playbackToken})
  check(replacementHeartbeat.status===200,'current seated viewer can refresh')
  const fresh=await db.playbackSession.findMany({where:{broadcastId:id,revokedAt:null,expiresAt:{gt:new Date()},lastHeartbeatAt:{gte:new Date(Date.now()-120000)}},select:{userId:true},distinct:['userId']})
  check(fresh.length===1&&fresh[0].userId===loser.id,'heartbeat cannot oversubscribe persisted active seats')
  console.log('BROADCAST_STALE_HEARTBEAT_HTTP_PASS')
  const rotated=await action('rotate-key')
  check(rotated.status===200&&rotated.data.id===id&&rotated.data.simulated===true&&rotated.data.streamKey!==started.data.streamKey,'simulated key replacement acknowledged')
  const session=await db.playbackSession.create({data:{broadcastId:id,userId:owner.id,tokenHash:createHash('sha256').update(randomBytes(24)).digest('hex'),expiresAt:new Date(Date.now()+600000)}})
  const endRace=await Promise.all([action('end'),action('end')])
  check(endRace.filter(r=>r.status===200).length===1&&endRace.filter(r=>r.status===409).length===1,'concurrent synthetic end has one winner')
  const ended=endRace.find(r=>r.status===200)!
  check(ended.data.id===id&&ended.data.status==='ENDED'&&ended.data.simulated===true&&ended.data.recordingStatus==='AVAILABLE','exact synthetic replay acknowledgement')
  const row=await db.liveBroadcast.findUniqueOrThrow({where:{id}})
  check(row.status==='ENDED'&&row.streamKeyHash===null&&row.ingestUrl===null&&row.recordingUrl?.startsWith('simulated://'),'ended preview revokes test ingest')
  check(!!(await db.playbackSession.findUniqueOrThrow({where:{id:session.id}})).revokedAt,'ending preview revokes playback sessions')
  check((await db.event.findUniqueOrThrow({where:{id:eventId}})).status==='PUBLISHED','ending preview does not end the actual event')
  check((await action('rotate-key')).status===409&&(await action('start')).status===409,'ended broadcast cannot rotate or restart')
  // Invitation-only access must be a real, revocable entitlement. Create a
  // disposable verified viewer, not a change to any shared seed identity.
  const invitationEmail='ci-viewer-'+randomUUID()+'@example.invalid'
  const invitationViewer=await db.user.create({data:{email:invitationEmail,displayName:'Disposable invited viewer',passwordHash:'not-a-login-credential',emailVerifiedAt:new Date()}})
  try{
   const guest=await actor(invitationEmail)
   const createdInvite=await call('',owner,{...body,title:'Invitation fixture',accessPolicy:'INVITED'})
   check(createdInvite.status===200,'invitation-only broadcast scheduled')
   const inviteId=createdInvite.data.broadcast.id as string;fixtureIds.push(inviteId)
   const invite=(action:string,actor=owner,expected=actor.id)=>call('/'+inviteId+'/invitation',actor,{expectedUserId:expected,email:invitationEmail,action})
   const roster=async(actor=owner,expected=actor.id,page='1')=>{
    const response=await fetch(base+'/broadcasts/'+inviteId+'/invitation?expectedUserId='+encodeURIComponent(expected)+'&page='+encodeURIComponent(page),{headers:{Cookie:actor.cookie,'x-forwarded-for':'192.0.2.112'}})
    return {status:response.status,data:await response.json(),headers:response.headers}
   }
   check((await roster(visitor)).status===403,'unrelated user cannot inspect invitation roster')
   check((await roster(owner,visitor.id)).status===409,'stale account cannot inspect invitation roster')
   check((await roster(owner,owner.id,'0')).status===400,'invalid invitation page rejected')
   check((await invite('GRANT',visitor)).status===403,'unrelated user cannot grant viewing access')
   check((await invite('GRANT',owner,visitor.id)).status===409,'stale account cannot grant viewing access')
   await db.event.update({where:{id:eventId},data:{visibility:'INVITE_ONLY'}})
   check((await invite('GRANT')).status===400,'private event admission required before grant')
   await db.rsvp.create({data:{eventId,userId:guest.id,name:'Disposable invited viewer',status:'APPROVED'}})
   await db.viewingEntitlement.create({data:{broadcastId:inviteId,userId:guest.id,kind:'PURCHASED',status:'ACTIVE'}})
   check((await invite('REVOKE')).status===409,'paid entitlement protected against invitation revocation')
   const mismatchedDetail=await fetch(base+'/broadcasts/'+inviteId+'/detail',{headers:{Cookie:guest.cookie}})
   check(mismatchedDetail.status===200&&(await mismatchedDetail.json()).access.allowed===false,'paid entitlement cannot override invitation-only policy')
   const paidRoster=await roster()
   check(paidRoster.status===200&&paidRoster.data.items.length===0,'paid entitlement excluded from private invitation roster')
   await db.viewingEntitlement.delete({where:{userId_broadcastId:{userId:guest.id,broadcastId:inviteId}}})
   check((await invite('GRANT')).status===200,'authorized grant recorded')
   check((await invite('GRANT')).data.state==='ACTIVE','repeat grant idempotent')
   const invitationAlerts=await db.notification.findMany({where:{userId:guest.id,type:'BROADCAST_INVITATION',link:'#/broadcast/'+inviteId}})
   check(invitationAlerts.length===1,'grant sends exactly one private in-app invitation despite duplicate request')
   check(await db.notification.count({where:{userId:visitor.id,type:'BROADCAST_INVITATION',link:'#/broadcast/'+inviteId}})===0,'unrelated viewer receives no invitation')
   const grantedRoster=await roster()
   check(grantedRoster.status===200&&grantedRoster.data.page===1&&grantedRoster.data.pageSize===20&&grantedRoster.data.hasMore===false&&grantedRoster.headers.get('cache-control')?.includes('no-store')&&grantedRoster.data.items.length===1&&grantedRoster.data.items[0].email===invitationEmail&&grantedRoster.data.items[0].state==='ACTIVE'&&grantedRoster.data.items[0].accountEligible===true&&Object.keys(grantedRoster.data.items[0]).sort().join(',')==='accountEligible,displayName,email,id,state','roster exposes only authorized invitation projection')
   check((await call('/'+inviteId+'/start',owner,{expectedUserId:owner.id})).status===200,'invitation fixture starts synthetic session')
   await db.user.update({where:{id:guest.id},data:{emailVerifiedAt:null}})
   check((await call('/'+inviteId+'/play',guest,{})).status===403,'invitation requires current verified account')
   await db.user.update({where:{id:guest.id},data:{emailVerifiedAt:new Date()}})
   const play=await call('/'+inviteId+'/play',guest,{expectedUserId:guest.id})
   check(play.status===200&&typeof play.data.playbackToken==='string','invited viewer can obtain protected playback')
   const revoked=await invite('REVOKE')
   check(revoked.status===200&&revoked.data.state==='REVOKED'&&revoked.headers.get('cache-control')?.includes('no-store'),'revocation acknowledged privately')
   check((await call('/'+inviteId+'/heartbeat',guest,{token:play.data.playbackToken})).status===403,'revocation invalidates existing playback')
   check((await call('/'+inviteId+'/play',guest,{})).status===403,'revoked viewer cannot obtain new playback')
   check((await invite('REVOKE')).data.state==='REVOKED','repeat revocation idempotent')
   const revokedRoster=await roster()
   check(revokedRoster.status===200&&revokedRoster.data.items[0]?.state==='REVOKED','revocation reflected in roster')
   const nextRoster=await roster(owner,owner.id,'2')
   check(nextRoster.status===200&&nextRoster.data.items.length===0&&nextRoster.data.hasMore===false,'invitation roster pages remain bounded')
   check(await db.auditLog.count({where:{entityType:'LiveBroadcast',entityId:inviteId,action:{in:['broadcast.invitation_granted','broadcast.invitation_revoked']}}})===2,'exact grant and revoke audit records')
   console.log('BROADCAST_INVITATION_HTTP_PASS')
  }finally{
   await db.user.delete({where:{id:invitationViewer.id}})
   await db.event.update({where:{id:eventId},data:{visibility:'PUBLIC'}})
  }
  // Provider-bound fixture, with the recorded original claimant differing
  // from the current organizer. No provider API calls are allowed in CI.
  const second=await call('',owner,{...body,title:'Synthetic stop intent fixture'})
  check(second.status===200,'second fixture scheduled')
  const pendingId=second.data.broadcast.id as string;fixtureIds.push(pendingId)
  await db.streamProviderClaim.create({data:{broadcastId:pendingId,accountId:'a'.repeat(32),operationId:randomUUID(),ownerId:visitor.id,state:'UNKNOWN',reservedMinutes:10,reservedViewerMinutes:500}})
  const stop=(actor=owner,expected=actor.id)=>call('/'+pendingId+'/request-stop',actor,{expectedUserId:expected})
  check((await stop(visitor)).status===403,'previous claimant cannot request stop after ownership transfer')
  check((await stop(owner,visitor.id)).status===409,'stale studio identity cannot request stop')
  const request=await stop()
  check(request.status===202&&request.data.state==='STOP_PENDING'&&Object.keys(request.data).length===1&&request.headers.get('cache-control')?.includes('no-store'),'current owner receives only private pending acknowledgement')
  const pending=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:pendingId}})
  check(pending.state==='UNKNOWN'&&pending.inputId===null&&!!pending.stopRequestedAt&&pending.reservedMinutes===10&&pending.reservedViewerMinutes===500,'unbound stop persists without provisioning or releasing budget')
  check((await stop()).status===202,'repeat pending stop accepted')
  const repeated=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:pendingId}})
  check(repeated.stopRequestedAt?.getTime()===pending.stopRequestedAt?.getTime(),'repeat stop preserves original durable timestamp')
  const staleStudio=await fetch(base+'/broadcasts?mine=1&orgId='+org.id+'&expectedUserId='+visitor.id,{headers:{Cookie:owner.cookie}})
  check(staleStudio.status===409,'stale native identity cannot inspect the private studio')
  const studio=await fetch(base+'/broadcasts?mine=1&orgId='+org.id+'&expectedUserId='+owner.id,{headers:{Cookie:owner.cookie}})
  const studioData=await studio.json()
  const safeRow=studioData.items?.find((x:{id:string})=>x.id===pendingId)
  check(studio.status===200&&studio.headers.get('cache-control')?.includes('no-store')&&safeRow?.providerBound===true&&safeRow.stopState==='STOP_PENDING'&&safeRow.canRequestStop===false,'private studio reports pending stop without retry control')
  check(!('providerClaim'in safeRow)&&!('ownerId'in safeRow.event.org)&&!JSON.stringify(safeRow).includes(pending.operationId),'private studio excludes raw claim and owner identifiers')
  const unrelated=await fetch(base+'/broadcasts?mine=1&orgId='+org.id,{headers:{Cookie:visitor.cookie}})
  check(unrelated.status===403,'unrelated viewer cannot inspect organizer stop state')
  // Same-time scheduled records exceed the legacy 40-row limit. The
  // private paginated endpoint must expose them without duplicate IDs.
  const extra=Array.from({length:43},(_,i)=>({id:randomUUID(),eventId,title:'Studio page fixture '+i,status:'SCHEDULED',viewerCapacity:50}))
  await db.liveBroadcast.createMany({data:extra});fixtureIds.push(...extra.map(x=>x.id))
  const collected=new Set<string>()
  let reachedEnd=false
  for(let page=1;page<=20;page++){
   const r=await fetch(base+'/broadcasts?mine=1&orgId='+org.id+'&expectedUserId='+owner.id+'&pageSize=20&page='+page,{headers:{Cookie:owner.cookie}})
   const data=await r.json()
   check(r.status===200&&data.page===page&&data.pageSize===20&&data.items.length<=20&&typeof data.hasMore==='boolean'&&r.headers.get('cache-control')?.includes('no-store'),'private broadcast page '+page+' is bounded and non-cacheable')
   for(const item of data.items){check(!collected.has(item.id),'broadcast is not repeated across pages');collected.add(item.id);check(!('providerClaim'in item)&&!('ownerId'in item.event.org),'page omits private provider identity')}
   if(!data.hasMore){reachedEnd=true;break}
  }
  check(reachedEnd&&extra.every(x=>collected.has(x.id)),'all 43 additional broadcast fixtures are reachable')
  const invalidPage=await fetch(base+'/broadcasts?mine=1&orgId='+org.id+'&page=1.5',{headers:{Cookie:owner.cookie}})
  check(invalidPage.status===400,'fractional studio page rejected')
  // Exercise real DB CAS and the worker against an injected fake transport.
  // The web/worker subprocesses are not reconfigured and no network calls occur.
  const flags={CF_STREAM_ACCOUNT_ID:pending.accountId,CF_STREAM_API_TOKEN:'synthetic_mock_token_only',IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_STOP_RECONCILIATION_ENABLED:'yes',IEVENTPLUX_STREAM_STOP_WORKER_ENABLED:'yes'}
  const previousFlags=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]))
  const config={accountId:pending.accountId,apiToken:flags.CF_STREAM_API_TOKEN,certificationEnabled:true}
  const uid='b'.repeat(32),providerUrl='https://api.cloudflare.com/client/v4/accounts/'+pending.accountId+'/stream/live_inputs/'+uid
  let enabled=true,connected=true,mismatch=false,calls:string[]=[]
  const transport=((url:string,init:RequestInit)=>{
   check(url===providerUrl,'only exact bound provider input observed')
   const method=String(init.method);calls.push(method)
   if(method==='PUT'){check(JSON.stringify(JSON.parse(init.body as string))===JSON.stringify({enabled:false}),'only provider disable allowed');enabled=false}
   else check(method==='GET','no provisioning or delete')
   return Promise.resolve(Response.json({success:true,errors:[],result:{uid,enabled,meta:{ieventpluxClaim:mismatch?'wrong':inputClaimTag(pending)},recording:{mode:'automatic',requireSignedURLs:true},status:connected?'connected':'client_disconnect'}}))
  }) as unknown as typeof fetch
  const rejects=async(fn:()=>Promise<unknown>,label:string)=>{let failed=false;try{await fn()}catch{failed=true}check(failed,label)}
  try{
   Object.assign(process.env,flags)
   process.env.IEVENTPLUX_STREAM_STOP_RECONCILIATION_ENABLED='no'
   await rejects(()=>reconcilePendingStreamStop(pendingId,pending.operationId,uid,config,transport),'disabled reconciliation refuses transport')
   check(calls.length===0,'disabled reconciliation has no provider call')
   process.env.IEVENTPLUX_STREAM_STOP_RECONCILIATION_ENABLED='yes'
   await rejects(()=>reconcilePendingStreamStop(pendingId,'wrong',uid,config,transport),'wrong operation rejected')
   check(calls.length===0,'wrong operation has no provider call')
   mismatch=true
   await rejects(()=>reconcilePendingStreamStop(pendingId,pending.operationId,uid,config,transport),'mismatched provider claim not bound')
   mismatch=false
   calls=[]
   check((await reconcilePendingStreamStop(pendingId,pending.operationId,uid,config,transport)).state==='STOP_PENDING','enabled input bound for stop only')
   check(calls.join(',')==='GET','reconciliation is observation only')
   const bound=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:pendingId}})
   check(bound.state==='STOP_BOUND'&&bound.inputId===uid&&bound.ownerId===visitor.id&&bound.reservedMinutes===10&&bound.reservedViewerMinutes===500&&bound.stopRequestedAt?.getTime()===pending.stopRequestedAt?.getTime(),'stop-only binding preserves claimant, intent and reservations')
   await rejects(()=>reconcilePendingStreamStop(pendingId,pending.operationId,uid,config,transport),'bound input cannot be replaced')
   calls=[]
   await db.streamProviderClaim.update({where:{broadcastId:pendingId},data:{updatedAt:new Date(Date.now()-180000)}})
   const race=await Promise.all([runStreamStopTick(transport),runStreamStopTick(transport)])
   check(race.reduce((n,x)=>n+x.attempted,0)===1&&calls.join(',')==='GET,PUT,GET','two retry ticks acquire only one durable lease')
   check((await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:pendingId}})).state==='STOP_BOUND','disabled but connected stays pending')
   calls=[]
   check((await runStreamStopTick(transport)).attempted===0&&calls.length===0,'durable cooldown prevents immediate retry')
   connected=false
   await db.streamProviderClaim.update({where:{broadcastId:pendingId},data:{updatedAt:new Date(Date.now()-180000)}})
   check((await runStreamStopTick(transport)).stopped===1&&calls.join(',')==='GET','verified disconnection completes stop without duplicate write')
   const finished=await db.streamProviderClaim.findUniqueOrThrow({where:{broadcastId:pendingId}})
   check(finished.state==='STOPPED'&&finished.reservedMinutes===10&&finished.reservedViewerMinutes===500,'stopped claim retains cumulative reservations')
  }finally{
   for(const [k,v] of Object.entries(previousFlags)){if(v===undefined)delete process.env[k];else process.env[k]=v}
  }
  console.log('BROADCAST_STOP_RECONCILIATION_DB_PASS')
  console.log('BROADCAST_STOP_INTENT_HTTP_PASS')
  console.log('BROADCAST_STUDIO_HTTP_SMOKE_PASS')
 }finally{
  if(fixtureIds.length)await db.auditLog.deleteMany({where:{entityType:'LiveBroadcast',entityId:{in:fixtureIds}}})
  if(fixtureIds.length)await db.streamProviderClaim.deleteMany({where:{broadcastId:{in:fixtureIds}}})
  if(eventId)await db.event.delete({where:{id:eventId}})
  await db.session.deleteMany({where:{id:{in:sessions}}})
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Studio test failed');process.exitCode=1}).finally(()=>db.$disconnect())
