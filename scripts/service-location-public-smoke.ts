/** Public HTTP acceptance with synthetic fixtures, against disposable CI only. No real users or GPS. */
import {randomUUID} from "node:crypto"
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
 await populatedAvailability()
 console.log('SERVICE_LOCATION_PUBLIC_SMOKE_PASS')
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
void main().catch(e=>{console.error(e instanceof Error?e.message:'Location acceptance failed');process.exitCode=1})
