/** Public HTTP acceptance only, against disposable CI. No account changes or real GPS. */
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
 check((await req('/service-providers/ci-synthetic-provider/presence','PATCH',{action:'START',consent:true,latitude:5.7,longitude:-.03})).status===401,'anonymous presence request denied')
 console.log('SERVICE_LOCATION_PUBLIC_SMOKE_PASS')
}
void main().catch(e=>{console.error(e instanceof Error?e.message:'Location acceptance failed');process.exitCode=1})
