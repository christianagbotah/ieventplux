/** Public HTTP acceptance with synthetic fixtures, against disposable CI only. No real users or GPS. */
import {randomUUID,randomBytes,createHash} from "node:crypto"
const url=new URL(process.env.DATABASE_URL??'postgresql://invalid/invalid')
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production'||!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Disposable CI database required.')
const base='http://127.0.0.1:3000/api/v1'
async function req(path:string,method='GET',body?:object){
 const r=await fetch(base+path,{method,headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})})
 return {status:r.status,data:await r.json().catch(()=>({}))}
}
const check=(v:unknown,label:string)=>{if(!v)throw new Error('LOCATION FAIL: '+label);console.log('PASS '+label)}
async function main(){
 const gh=await req('/service-areas?includePublic=1&q=Ashai')
 check(gh.status===200&&gh.data.items.some((a:{name:string})=>a.name==='Ashaiman'),'Ashaiman prefix autocomplete')
 const ng=await req('/service-areas?includePublic=1&country=NG&q=Lagos')
 check(ng.status===200&&ng.data.locationMode==='REGISTRATION_ONLY'&&ng.data.items.some((a:{name:string;country:string})=>a.name==='Lagos'&&a.country==='NG'),'country-scoped global registration autocomplete')
 check((await req('/service-areas?country=NG&q=Lagos')).status===400,'legacy catalogue cannot be expanded by country')
 const gps=await req('/service-areas','POST',{country:'NG',latitude:6.45,longitude:3.39})
 check(gps.status===200&&gps.data.items.some((a:{name:string})=>a.name==='Lagos'),'global coarse lookup')
 check((await req('/service-areas','POST',{country:'NG',latitude:6.451,longitude:3.39})).status===400,'precise device coordinates rejected')
 const area=gh.data.items.find((a:{name:string})=>a.name==='Ashaiman')
 const nearby=await req('/service-providers/nearby?radiusKm=5&areaId='+encodeURIComponent(area.id))
 check(nearby.status===200&&Array.isArray(nearby.data.items),'public radius discovery available')
 check(nearby.data.map&&Number.isFinite(nearby.data.map.anchor.latitude)&&Array.isArray(nearby.data.map.groups),'nearby map uses a public community anchor')
 check(nearby.data.map.groups.every((g:object)=>Object.keys(g).every(k=>['name','latitude','longitude','categories','count','available'].includes(k))),'map groups expose only public centroids and counts')
 check(nearby.data.items.every((item:object)=>Object.keys(item).every(k=>['id','displayName','category','country','community','availability','lastConfirmedAt','region','proximity','locationMode','distanceBandKm'].includes(k))),'public projection excludes private coordinates and session identifiers')
 check(nearby.data.items.every((x:{distanceBandKm:number},i:number,rows:{distanceBandKm:number}[])=>Number.isInteger(x.distanceBandKm)&&x.distanceBandKm>=0&&x.distanceBandKm<=5&&(i===0||rows[i-1].distanceBandKm<=x.distanceBandKm)),'public distance bands respect radius and order')
 for(const mode of ['ALL','AVAILABLE','CURRENT']){
  const filtered=await req('/service-providers/nearby?radiusKm=5&areaId='+encodeURIComponent(area.id)+'&mode='+mode)
  check(filtered.status===200&&filtered.data.mode===mode,'availability filter '+mode+' acknowledged')
  check(filtered.data.items.every((x:{availability:string;locationMode:string})=>mode==='ALL'||x.availability==='AVAILABLE'&&(mode==='AVAILABLE'||x.locationMode==='CURRENT_COMMUNITY')),'availability filter '+mode+' excludes stale results')
  check(filtered.data.map.groups.reduce((n:number,g:{count:number})=>n+g.count,0)===filtered.data.items.length,'availability filter '+mode+' map and list agree')
 }
 check((await req('/service-providers/nearby?areaId='+encodeURIComponent(area.id)+'&mode=GPS')).status===400,'invalid mode rejected')
 check((await req('/service-providers/ci-synthetic-provider/presence','PATCH',{action:'START',consent:true,latitude:5.7,longitude:-.03})).status===401,'anonymous presence request denied')
 await distinctModeration()
 await concurrentModeration()
 await populatedAvailability()
 await privateLocationAcceptance()
 console.log('SERVICE_LOCATION_PUBLIC_SMOKE_PASS')
}
async function distinctModeration(){
 const {db}=await import('../src/lib/db')
 // Different public spelling and a deliberately different coarse centroid.
 // Neither a case-insensitive name query nor the GPS window may be used
 // as evidence that the independently reviewed inactive anchor is absent.
 const inactive=await db.serviceArea.create({data:{country:'GH',region:'Greater Accra',name:'Áshaiman',latitude:5.95,longitude:.2,active:false,createdBy:'synthetic-ci'}})
 try{
  const listed=await req('/service-areas?includePublic=1&q=Ashai')
  check(listed.status===200&&!listed.data.items.some((a:{id:string;name:string})=>a.id==='geo-gh-2304121'||a.name==='Ashaiman'||a.id===inactive.id),'inactive accent-equivalent locality suppresses public autocomplete fallback')
  const positioned=await req('/service-areas','POST',{latitude:5.7,longitude:-.03})
  check(positioned.status===200&&!positioned.data.items.some((a:{id:string;name:string})=>a.id==='geo-gh-2304121'||a.name==='Ashaiman'||a.id===inactive.id),'inactive accent-equivalent locality suppresses position lookup fallback')
  check((await req('/service-providers/nearby?areaId=geo-gh-2304121&radiusKm=5')).status===404,'inactive equivalent locality cannot be resolved by public gazetteer ID')
  check((await req('/service-areas?includePublic=1&country=NG&q=Lagos')).data.locationMode==='REGISTRATION_ONLY','international registration scope remains unchanged')
 }finally{
  await db.serviceArea.delete({where:{id:inactive.id}})
  await db.$disconnect()
 }
}
async function concurrentModeration(){
 const {db}=await import('../src/lib/db')
 const {loadServiceAreaModeration,canonicalServiceArea}=await import('../src/server/service-location-resolution')
 const prefix='CI '+randomUUID(),region='Greater Accra',names=[prefix+' Ashaiman',prefix+' Áshaiman']
 let ready=0,release!:()=>void
 const gate=new Promise<void>(resolve=>{release=resolve})
 try{
  // Both independent SERIALIZABLE transactions read the same region
  // before either inserts. Exact DB uniqueness alone cannot detect this
  // normalization-equivalent race: the predicate read must serialize it.
  const results=await Promise.allSettled(names.map(name=>db.$transaction(async tx=>{
   const candidate={name,region}
   const state=canonicalServiceArea(await loadServiceAreaModeration(tx,[candidate]),candidate)
   if(++ready===2)release()
   await gate
   if(state.status!=='MISSING')throw new Error('Unexpected pre-existing fixture')
   return tx.serviceArea.create({data:{country:'GH',region,name,latitude:5.7,longitude:-.03,createdBy:'synthetic-ci'}})
  },{isolationLevel:'Serializable',timeout:10000,maxWait:5000})))
  check(results.filter(r=>r.status==='fulfilled').length===1,'only one concurrent equivalent reviewer anchor committed')
  const rejected=results.find(r=>r.status==='rejected')
  check(rejected?.status==='rejected'&&rejected.reason?.code==='P2034','competing normalized insert fails with a serialization conflict')
  const saved=await db.serviceArea.findMany({where:{country:'GH',region,name:{in:names}}})
  check(saved.length===1,'no duplicate canonical anchor persisted')
  const legacy=await req('/service-areas?q='+encodeURIComponent(prefix))
  check(legacy.status===200&&legacy.data.locationMode==='COMMUNITY_ANCHOR_ONLY'&&legacy.data.items.length===1&&legacy.data.items[0].id===saved[0].id,'legacy reviewed location list remains compatible')
  check(Object.keys(legacy.data.items[0]).sort().join(',')==='country,id,name,region','legacy reviewed location projection has no coordinates or private fields')
 }finally{
  await db.serviceArea.deleteMany({where:{country:'GH',region,name:{in:names},createdBy:'synthetic-ci'}})
  await db.$disconnect()
 }
}
async function populatedAvailability(){
 const {db}=await import('../src/lib/db')
 const key=randomUUID(),users:string[]=[],providers:string[]=[],areas:string[]=[]
 const now=new Date(),fresh=new Date(now.getTime()+5*60_000),stale=new Date(now.getTime()-20*60_000)
 try{
  const addArea=async(label:string,latitude:number)=>{
   const a=await db.serviceArea.create({data:{country:'GH',region:'Greater Accra',name:'CI '+label+' '+key,latitude,longitude:-.03,createdBy:'synthetic-ci'}});areas.push(a.id);return a.id
  }
  const anchor=await addArea('anchor',5.7),far=await addArea('far',5.73)
  const create=async(label:string,available:boolean,areaId:string,sharing:'fresh'|'expired'|'none',revoked=false)=>{
   const u=await db.user.create({data:{email:randomUUID()+'@example.invalid',displayName:'Synthetic CI '+label,passwordHash:'synthetic',emailVerifiedAt:now}});users.push(u.id)
   const p=await db.serviceProviderProfile.create({data:{ownerId:u.id,category:'BARBER',country:'GH',community:'CI fixture',displayName:'Synthetic CI '+label,serviceDescription:'Synthetic availability fixture',reviewStatus:'APPROVED',published:true,jurisdictionApproved:true,availabilityState:available?'AVAILABLE':'OFFLINE',availableUntil:available?fresh:null,lastConfirmedAt:available?now:null}});providers.push(p.id)
   await db.providerServiceAreaConsent.create({data:{providerId:p.id,areaId,consentedAt:now,revokedAt:revoked?now:null}})
   if(sharing!=='none')await db.providerServicePresence.create({data:{providerId:p.id,areaId,sessionId:randomUUID(),startedAt:now,lastSeenAt:sharing==='fresh'?now:stale,expiresAt:sharing==='fresh'?fresh:stale}})
   return p.id
  }
  const current=await create('current',true,anchor,'fresh'),offline=await create('offline',false,anchor,'none'),expired=await create('expired',true,far,'expired'),registered=await create('registered',true,far,'none'),revoked=await create('revoked',true,anchor,'fresh',true)
  async function list(mode:string){
   const r=await req('/service-providers/nearby?radiusKm=5&category=BARBER&areaId='+encodeURIComponent(anchor)+'&mode='+mode)
   check(r.status===200&&r.data.mode===mode,'populated '+mode+' response')
   const rows=r.data.items.filter((x:{id:string})=>providers.includes(x.id))
   check(!rows.some((x:{id:string})=>x.id===revoked),'revoked consent excluded from '+mode)
   return rows
  }
  const all=await list('ALL'),available=await list('AVAILABLE'),live=await list('CURRENT')
  check(all.length===4&&all[0].distanceBandKm===0&&all[3].distanceBandKm===4,'populated distance ranking and offline directory fallback')
  check(available.length===3&&!available.some((x:{id:string})=>x.id===offline),'available mode excludes offline')
  check(available.some((x:{id:string;locationMode:string})=>x.id===expired&&x.locationMode==='REGISTERED_COMMUNITY'),'expired presence falls back only to registered community')
  check(live.length===1&&live[0].id===current&&live[0].locationMode==='CURRENT_COMMUNITY','current mode excludes expired, stationary and offline providers')
  await db.providerServicePresence.update({where:{providerId:current},data:{expiresAt:stale}})
  check((await list('CURRENT')).length===0,'expired lease disappears from current results')
  check((await list('AVAILABLE')).some((x:{id:string;locationMode:string})=>x.id===current&&x.locationMode==='REGISTERED_COMMUNITY'),'availability still works without active sharing')
 }finally{
  await db.providerServicePresence.deleteMany({where:{providerId:{in:providers}}})
  await db.providerServiceAreaConsent.deleteMany({where:{providerId:{in:providers}}})
  await db.serviceProviderProfile.deleteMany({where:{id:{in:providers}}})
  await db.serviceArea.deleteMany({where:{id:{in:areas}}})
  await db.user.deleteMany({where:{id:{in:users}}})
  await db.$disconnect()
 }
}
async function privateLocationAcceptance(){
 const {db}=await import('../src/lib/db')
 const ids:string[]=[];let providerId='',areaId='',enquiryId=''
 try{
  const now=new Date()
  const account=async()=>{const u=await db.user.create({data:{email:randomUUID()+'@example.invalid',displayName:'Synthetic location test',passwordHash:'synthetic',emailVerifiedAt:now}});ids.push(u.id);const token=randomBytes(32).toString('hex');await db.session.create({data:{userId:u.id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+600000)}});return {id:u.id,token}}
  const provider=await account(),customer=await account(),other=await account()
  const area=await db.serviceArea.create({data:{country:'GH',region:'Greater Accra',name:'Private GPS CI '+randomUUID(),latitude:5.7,longitude:-.03,createdBy:'synthetic-ci'}});areaId=area.id
  const service=await db.serviceProviderProfile.create({data:{ownerId:provider.id,category:'BARBER',country:'GH',community:'Synthetic fixture',displayName:'Synthetic provider',serviceDescription:'Synthetic private GPS fixture',reviewStatus:'APPROVED',published:true,jurisdictionApproved:true,availabilityState:'AVAILABLE',availableUntil:new Date(Date.now()+600000),lastConfirmedAt:now}});providerId=service.id
  await db.providerServiceAreaConsent.create({data:{providerId,areaId,consentedAt:now}})
  const enquiry=await db.serviceEnquiry.create({data:{providerId,customerId:customer.id,requestKey:randomUUID(),description:'Synthetic test only',community:'Synthetic',status:'QUOTED',quoteMinor:1000,quoteNote:'Synthetic quotation note',quoteExpiresAt:new Date(Date.now()+600000)}});enquiryId=enquiry.id
  const path='/service-enquiries/'+enquiryId+'/private-location'
  async function call(account:{id:string;token:string},method='GET',body?:object,expected=account.id){
   const r=await fetch(base+path+'?expectedUserId='+encodeURIComponent(expected),{method,headers:{Cookie:'ievx_session='+account.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})
   return {status:r.status,data:await r.json(),cache:r.headers.get('Cache-Control')}
  }
  const point=()=>({latitude:5.712345,longitude:-.031234,accuracy:9,capturedAt:Date.now()})
  const start=()=>({action:'START',consent:true,point:point()})
  const road=()=>({consent:true,point:point()})
  check((await req(path)).status===401,'private location anonymous denied')
  check((await req(path,'POST',road())).status===401,'anonymous road estimate denied')
  check((await call(customer,'POST',road())).data.estimate===null,'unaccepted quote cannot obtain a road estimate')
  check((await call(provider,'PATCH',start())).status===403,'unaccepted quote cannot share')
  await db.serviceEnquiry.update({where:{id:enquiryId},data:{status:'QUOTE_ACCEPTED'}})
  check((await call(customer,'PATCH',start())).status===403,'customer cannot write provider position')
  check((await call(other)).status===404,'unrelated account cannot read position')
  check((await call(provider,'PATCH',start(),customer.id)).status===409,'account mismatch denied')
  const initial=await call(provider,'PATCH',start());check(initial.status===200&&initial.data.sessionId,'explicit provider sharing started')
  const sessionId=initial.data.sessionId
  const read=await call(customer);check(read.status===200&&read.data.point?.latitude===5.712345&&read.cache?.includes('no-store'),'customer receives exact fresh fix with no-store')
  check(Array.isArray(read.data.landmarks)&&read.data.landmarks.length<=12&&read.data.landmarks.every((p:object)=>Object.keys(p).every(k=>['name','latitude','longitude'].includes(k))),'private map receives public landmark context only')
  check((await call(provider)).status===403,'provider cannot use customer read surface')
  check((await call(provider,'POST',road())).status===403,'provider cannot request customer road estimate')
  check((await call(other,'POST',road())).status===404,'unrelated account cannot request road estimate')
  check((await call(customer,'POST',road(),other.id)).status===409,'mismatched account cannot request road estimate')
  check((await call(customer,'POST',{...road(),consent:false})).status===400,'road estimate requires explicit one-time consent')
  if(!process.env.PRIVATE_OSRM_ORIGIN){
   const disabled=await call(customer,'POST',road())
   check(read.data.canEstimateRoad===false&&disabled.status===200&&disabled.data.estimate===null&&disabled.cache?.includes('no-store'),'unconfigured road routing stays off; no fallback ETA')
  }
  const stored=await db.$queryRaw<{ciphertext:string}[]>`SELECT ciphertext FROM "EnquiryPrivateLocation" WHERE "enquiryId"=${enquiryId} AND "expiresAt">CAST(${new Date().toISOString()} AS timestamp(3))`
  check(stored.length===1&&!stored[0]?.ciphertext.includes('5.712345'),'point stored only as ciphertext')
  const next={...point(),latitude:5.723456}
  check((await call(provider,'PATCH',{action:'HEARTBEAT',sessionId,point:next})).status===200,'foreground heartbeat renews lease')
  check((await call(customer)).data.point.latitude===next.latitude,'customer receives latest fix')
  await db.userBlock.create({data:{blockerId:customer.id,blockedId:provider.id}})
  check((await call(customer)).data.point===null,'blocked relationship stops disclosure')
  check((await call(provider,'PATCH',{action:'HEARTBEAT',sessionId,point:point()})).status===403,'blocked relationship stops updates')
  await db.userBlock.deleteMany({where:{blockerId:customer.id,blockedId:provider.id}})
  check((await call(customer)).data.point===null,'unblocking does not restore revoked sharing')
  check((await call(provider,'PATCH',{action:'STOP',sessionId})).status===200,'provider may stop explicitly')
  check((await call(customer)).data.point===null,'stopped position not disclosed')
  check((await call(customer,'POST',road())).data.estimate===null,'stopped sharing denies road estimate')
  const again=await call(provider,'PATCH',start());check(again.status===200,'new explicit session allowed')
  const expired=new Date(Date.now()-1000),started=new Date(Date.now()-61000)
  await db.$executeRaw`UPDATE "EnquiryPrivateLocation" SET "startedAt"=CAST(${started.toISOString()} AS timestamp(3)),"lastSeenAt"=CAST(${started.toISOString()} AS timestamp(3)),"expiresAt"=CAST(${expired.toISOString()} AS timestamp(3)) WHERE "enquiryId"=${enquiryId}`
  check((await call(customer)).data.point===null,'expired position not disclosed')
  check((await call(provider,'PATCH',{action:'HEARTBEAT',sessionId:again.data.sessionId,point:point()})).status===409,'expired session cannot resume')
  check((await call(provider,'PATCH',start())).status===200,'new session after expiry requires consent')
  await db.providerServiceAreaConsent.update({where:{providerId},data:{revokedAt:new Date()}})
  check((await call(customer)).data.point===null,'revoked community consent stops disclosure')
 }finally{
  if(enquiryId)await db.serviceEnquiry.deleteMany({where:{id:enquiryId}})
  if(providerId)await db.providerServiceAreaConsent.deleteMany({where:{providerId}})
  if(providerId)await db.serviceProviderProfile.deleteMany({where:{id:providerId}})
  if(areaId)await db.serviceArea.deleteMany({where:{id:areaId}})
  await db.userBlock.deleteMany({where:{OR:[{blockerId:{in:ids}},{blockedId:{in:ids}}]}})
  await db.user.deleteMany({where:{id:{in:ids}}})
  await db.$disconnect()
 }
}
void main().catch(e=>{console.error(e instanceof Error?e.message:'Location acceptance failed');process.exitCode=1})
