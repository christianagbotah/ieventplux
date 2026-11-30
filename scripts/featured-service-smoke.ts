/** Synthetic CI-only real HTTP lifecycle. Never use a deployed database. */
import {db} from '../src/lib/db'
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
 console.log('FEATURED_SERVICE_HTTP_LIFECYCLE_PASSED')
}finally{await db.$disconnect()}
