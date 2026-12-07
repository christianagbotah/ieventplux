/** Synthetic CI-only real HTTP lifecycle. Never use a deployed database. */
import {db} from '../src/lib/db'
import {randomUUID} from 'node:crypto'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw Error('CI only')
const url=new URL(process.env.DATABASE_URL||'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.pathname!=='/ieventplux')throw Error('Disposable database required')
const base='http://127.0.0.1:3029/api/v1'
const ips=new Map<string,string>()
const check=(v:unknown,label:string)=>{if(!v)throw Error(label);console.log('PASS '+label)}
async function req(method:string,path:string,cookie?:string,body?:Record<string,unknown>){
 const r=await fetch(base+path,{method,headers:{'X-Forwarded-For':cookie?ips.get(cookie)??'192.0.2.240':'192.0.2.240',...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})
 return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')}
}
async function login(email:string){
 const ip='192.0.2.'+(180+ips.size)
 const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':ip},body:JSON.stringify({email,password:'Dev@12345'})})
 const cookie=(r.headers.getSetCookie()[0]??'').split(';')[0]??''
 check(r.ok&&cookie.startsWith('ievx_session='),'seed account session')
 ips.set(cookie,ip)
 return cookie
}
try{
 const owner=await login('pastor@lightworld.dev'),visitor=await login('ama@example.dev'),admin=await login('admin@ieventplux.dev')
 const sample={category:'PHOTOGRAPHY',country:'GH',community:'Accra',displayName:'CI synthetic photography',serviceDescription:'Synthetic editorial featuring acceptance only.'}
 const created=await req('POST','/service-providers',owner,sample)
 check(created.status===201&&created.data.item.reviewStatus==='PENDING','owner submits pending provider')
 const id=created.data.item.id as string,review='/admin/service-providers/'+id,feature=review+'/feature',state='/service-providers/'+id,feed='/discovery/featured-services'
 const decision={action:'FEATURE',days:7,reason:'Independent synthetic editorial review'}
 async function visible(expected:boolean){
  const r=await req('GET',feed)
  check(r.status===200&&r.data.billingEnabled===false&&r.cache?.includes('no-store'),'public feed is nonbillable and uncached')
  const item=r.data.items.find((p:{id:string})=>p.id===id)
  check(Boolean(item)===expected,expected?'eligible feature visible':'ineligible feature hidden')
  if(item)check(Object.keys(item).every(k=>['id','displayName','category','country','community','availability','lastConfirmedAt'].includes(k)),'public field allowlist')
 }
 check((await req('PATCH',feature,undefined,decision)).status===401,'anonymous feature denied')
 check((await req('PATCH',feature,visitor,decision)).status===403,'ordinary account feature denied')
 check((await req('PATCH',feature,admin,decision)).status===401,'admin elevation required')
 check((await req('POST','/auth/elevate',admin,{password:'Dev@12345'})).status===200,'admin elevated')
 check((await req('PATCH',feature,admin,decision)).status===400,'pending provider cannot be featured')
 await visible(false)
 check((await req('PATCH',review,admin,{decision:'APPROVE',reason:'Synthetic independent provider review',attested:true})).status===200,'independent approval')
 check((await req('PATCH',feature,admin,decision)).status===400,'unpublished provider cannot be featured')
 check((await req('PATCH',state,visitor,{action:'PUBLISH'})).status===404,'foreign owner cannot publish')
 check((await req('PATCH',state,owner,{action:'PUBLISH'})).status===200,'owner publishes approved listing')
 // Run the enquiry-to-appointment journey only on the disposable CI provider.
 const providerOwner=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'},select:{id:true}})
 const customer=await db.user.findUniqueOrThrow({where:{email:'ama@example.dev'},select:{id:true}})
 const eq='/service-enquiries',ap='/service-appointments'
 const ownerQuery='?expectedUserId='+providerOwner.id,customerQuery='?expectedUserId='+customer.id
 const enquiryBody={providerId:id,requestKey:randomUUID(),community:'CI synthetic',description:'Synthetic photography enquiry for isolated CI.'}
 check((await req('GET',eq+ownerQuery,visitor)).status===409,'stale account enquiry read rejected')
 check((await req('POST',eq+ownerQuery,visitor,enquiryBody)).status===409,'stale account enquiry submission rejected')
 const enquiry=await req('POST',eq+customerQuery,visitor,enquiryBody)
 check(enquiry.status===201&&enquiry.data.bookingEnabled===false&&enquiry.data.paymentEnabled===false&&enquiry.cache?.includes('no-store'),'private enquiry created without payment or booking')
 const enquiryId=enquiry.data.id as string
 const replay=await req('POST',eq+customerQuery,visitor,enquiryBody)
 check(replay.status===200&&replay.data.id===enquiryId&&replay.data.replayed===true,'identical enquiry retries reuse record')
 const customerList=await req('GET',eq+customerQuery,visitor)
 check(customerList.data.items.some((r:{id:string;role:string})=>r.id===enquiryId&&r.role==='CUSTOMER'),'customer sees own enquiry')
 const providerList=await req('GET',eq+ownerQuery,owner)
 check(providerList.data.items.some((r:{id:string;role:string})=>r.id===enquiryId&&r.role==='PROVIDER'),'provider sees incoming enquiry')
 check(!(await req('GET',eq,admin)).data.items.some((r:{id:string})=>r.id===enquiryId),'unrelated administrator cannot read private enquiry')
 check((await req('GET',eq+customerQuery+'&pageSize=1.5',visitor)).status===400,'fractional enquiry page rejected')
 check((await req('GET',eq+'?before='+enquiryId,admin)).status===400,'foreign enquiry cursor rejected')
 const older=await req('GET',eq+customerQuery+'&before='+enquiryId+'&pageSize=1',visitor)
 check(older.status===200&&older.data.items.length<=1&&older.data.items.every((r:{id:string})=>r.id!==enquiryId)&&older.cache?.includes('no-store'),'scoped enquiry cursor excludes anchor and preserves privacy')
 const quoteBody={action:'QUOTE',quoteMinor:15000,quoteNote:'Synthetic scope only'}
 check((await req('PATCH',eq+'/'+enquiryId+customerQuery,owner,quoteBody)).status===409,'stale account quotation rejected')
 check((await req('PATCH',eq+'/'+enquiryId+ownerQuery,owner,quoteBody)).data.item?.status==='QUOTED','provider quotation recorded')
 check((await req('PATCH',eq+'/'+enquiryId+customerQuery,visitor,{action:'ACCEPT_QUOTE'})).data.item?.status==='QUOTE_ACCEPTED','customer accepts non-binding quote')
 const slot=new Date(Math.ceil((Date.now()+2*3600000)/60000)*60000).toISOString()
 const booking={enquiryId,startsAt:slot,durationMinutes:60}
 check((await req('GET',ap+ownerQuery,visitor)).status===409,'stale account appointment list rejected')
 check((await req('POST',ap+ownerQuery,visitor,booking)).status===409,'stale account appointment request rejected')
 const requested=await req('POST',ap+customerQuery,visitor,booking)
 check(requested.status===201&&requested.data.item.status==='REQUESTED'&&requested.data.paymentEnabled===false&&requested.data.dispatchEnabled===false,'private appointment requested without payment or dispatch')
 const appointmentId=requested.data.item.id as string
 const repeated=await req('POST',ap+customerQuery,visitor,booking)
 check(repeated.status===200&&repeated.data.replayed===true&&repeated.data.item.id===appointmentId,'identical appointment retry returns same record')
 check((await req('PATCH',ap+'/'+appointmentId+customerQuery,owner,{action:'CONFIRM'})).status===409,'stale account cannot confirm appointment')
 check((await req('PATCH',ap+'/'+appointmentId+customerQuery,visitor,{action:'CONFIRM'})).status===400,'customer cannot confirm own request')
 const confirmed=await req('PATCH',ap+'/'+appointmentId+ownerQuery,owner,{action:'CONFIRM'})
 check(confirmed.status===200&&confirmed.data.item.status==='CONFIRMED'&&confirmed.cache?.includes('no-store'),'provider confirms exact private appointment')
 check((await req('PATCH',ap+'/'+appointmentId,admin,{action:'CANCEL'})).status===404,'unrelated administrator cannot cancel private appointment')
 check((await req('PATCH',ap+'/'+appointmentId+customerQuery,visitor,{action:'CANCEL'})).data.item?.status==='CANCELLED','customer cancels future appointment')
 const notifications=await req('GET','/notifications?pageSize=50&expectedUserId='+customer.id,visitor)
 check(notifications.status===200&&Array.isArray(notifications.data.items),'customer notification list available')
 check(notifications.data.items.some((n:{type:string;link:string})=>n.type==='SERVICE_APPOINTMENT_UPDATE'&&n.link==='#/services/enquiries'),'service decision alert has internal workspace destination')
 console.log('SERVICE_ENQUIRY_APPOINTMENT_HTTP_LIFECYCLE_PASSED')

 check((await req('PATCH',feature,admin,{...decision,days:15})).status===400,'duration bounded')
 check((await req('PATCH',feature,admin,{...decision,priceMinor:100})).status===400,'billing injection denied')
 const featured=await req('PATCH',feature,admin,decision)
 check(featured.status===200&&featured.data.billingEnabled===false&&featured.cache?.includes('no-store'),'editorial feature without payment')
 await visible(true)
 check(await db.auditLog.count({where:{entityType:'ServiceProviderProfile',entityId:id,action:'service-provider.feature'}})===1,'successful feature audited once')
 await db.serviceProviderProfile.update({where:{id},data:{featuredUntil:new Date(Date.now()-60000)}})
 await visible(false)
 check((await req('PATCH',feature,admin,decision)).status===200,'eligible feature renewed')
 check((await req('PATCH',feature,admin,{action:'REMOVE',reason:'Synthetic editorial removal'})).status===200,'admin removes feature')
 await visible(false)
 check((await req('PATCH',feature,admin,decision)).status===200,'feature restored')
 check((await req('PATCH',state,owner,{action:'UNPUBLISH'})).status===200,'owner unpublishes')
 check((await db.serviceProviderProfile.findUniqueOrThrow({where:{id}})).featuredUntil===null,'unpublish clears stored feature')
 await visible(false)
 check((await req('PATCH',state,owner,{action:'PUBLISH'})).status===200,'owner republishes')
 await visible(false)
 check((await req('PATCH',feature,admin,decision)).status===200,'new review required after republish')
 check((await req('PATCH',review,admin,{decision:'SUSPEND',reason:'Synthetic suspension review',attested:true})).status===200,'admin suspends')
 check((await db.serviceProviderProfile.findUniqueOrThrow({where:{id}})).featuredUntil===null,'suspension clears stored feature')
 await visible(false)
 const adminUser=await db.user.findUniqueOrThrow({where:{email:'admin@ieventplux.dev'}})
 const own=await db.serviceProviderProfile.create({data:{...sample,category:'CLEANING',ownerId:adminUser.id,reviewStatus:'APPROVED',published:true,jurisdictionApproved:true}})
 check((await req('PATCH','/admin/service-providers/'+own.id+'/feature',admin,decision)).status===403,'administrator cannot feature own listing')
 const ownerUser=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'}})
 const regulated=await db.serviceProviderProfile.create({data:{...sample,category:'TAXI',ownerId:ownerUser.id,reviewStatus:'APPROVED',published:true,jurisdictionApproved:true,credentialValidUntil:new Date(Date.now()+86400000)}})
 check((await req('PATCH','/admin/service-providers/'+regulated.id+'/feature',admin,decision)).status===400,'regulated provider cannot be featured even with future credential')

 // Use isolated database fixtures only. Confirm actual admin authorization,
 // stale-revision rejection, duplicate handling and private-state persistence.
 const custom=await req('POST','/service-providers',owner,{...sample,category:'OTHER',otherCategory:'Hair grooming CI',displayName:'Synthetic custom hair service',serviceDescription:'Synthetic hair grooming and barber review fixture.'})
 check(custom.status===201&&custom.data.item.category==='OTHER:hair grooming ci'&&custom.data.item.reviewStatus==='PENDING','custom category enters private review queue')
 const customId=custom.data.item.id as string,customReview='/admin/service-providers/'+customId
 const pending=await db.serviceProviderProfile.findUniqueOrThrow({where:{id:customId}})
 const classify={decision:'CLASSIFY',category:'BARBER',expectedCategory:pending.category,expectedUpdatedAt:pending.updatedAt.toISOString(),reason:'Synthetic classification of hair grooming fixture',attested:true}
 check((await req('PATCH',customReview,visitor,classify)).status===403,'ordinary account cannot classify')
 check((await req('PATCH',customReview,admin,{...classify,expectedUpdatedAt:new Date(0).toISOString()})).status===409,'stale category review rejected')
 check((await req('PATCH',customReview,admin,{...classify,category:'PHOTOGRAPHY'})).status===409,'duplicate owner category classification rejected')
 // Fixture owner must have an unused category; use only a genuinely unused
 // known category for this synthetic test, never modify existing profiles.
 const categories=['BARBER','CARPENTRY','MECHANIC','CLEANING','EVENT_EQUIPMENT','PLUMBING']
 const owned=await db.serviceProviderProfile.findMany({where:{ownerId:pending.ownerId,country:'GH'},select:{category:true}})
 const free=categories.find(c=>!owned.some(x=>x.category===c))
 check(!!free,'isolated fixture has unused supported category')
 const classified=await req('PATCH',customReview,admin,{...classify,category:free})
 check(classified.status===200&&classified.data.item.category===free&&classified.data.item.reviewStatus==='PENDING'&&classified.data.item.published===false&&classified.cache?.includes('no-store'),'classification is private and requires separate approval')
 const saved=await db.serviceProviderProfile.findUniqueOrThrow({where:{id:customId}})
 check(!saved.jurisdictionApproved&&!saved.published&&saved.featuredUntil===null&&saved.availabilityState==='OFFLINE','classified record remains inactive')
 check((await req('PATCH','/service-providers/'+customId,owner,{action:'PUBLISH'})).status===400,'owner cannot publish classified but unapproved listing')
 check(await db.auditLog.count({where:{entityType:'ServiceProviderProfile',entityId:customId,action:'service-provider.classify'}})===1,'successful classification audited exactly once')
 console.log('SERVICE_CATEGORY_CLASSIFICATION_HTTP_PASS')
 console.log('FEATURED_SERVICE_HTTP_LIFECYCLE_PASSED')
}finally{await db.$disconnect()}
