import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit,errors,readJson} from '@/server/api'
import {GHANA_REGIONS} from '@/server/service-area-catalogue-policy'
import {coarseGhanaPin,localityDistance,localityProjection,nearestPublicLocalities,searchPublicLocalities} from '@/server/service-location-catalogue'
import {isInternationalCountry,searchWorldLocalities,parseWorldPin,nearestWorldLocalities} from '@/server/world-service-localities'
import {loadServiceAreaModeration,mergeModeratedServiceAreas} from '@/server/service-location-resolution'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'no-store'}
const projection={id:true,name:true,region:true,country:true,active:true,latitude:true,longitude:true} as const
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'service-area-list',90,60000)
  const region=req.nextUrl.searchParams.get('region')||'',q=(req.nextUrl.searchParams.get('q')||'').trim()
  if((region&&!GHANA_REGIONS.some(r=>r===region))||q.length>100)throw errors.badRequest('Invalid community search.')
  const expanded=req.nextUrl.searchParams.get('includePublic')==='1'
  const country=req.nextUrl.searchParams.get('country')??'GH'
  if(country!=='GH'){
   if(!expanded||!isInternationalCountry(country)||region)throw errors.badRequest('Choose a valid country for public location search.')
   return jsonOk({items:searchWorldLocalities(country,q),regions:[],locationMode:'REGISTRATION_ONLY',attribution:'GeoNames (CC BY 4.0)'},{headers})
  }
  if(!expanded){
   const stored=await db.serviceArea.findMany({where:{country:'GH',active:true,...(region?{region}:{}),...(q?{name:{contains:q,mode:'insensitive'}}:{})},select:projection,orderBy:[{region:'asc'},{name:'asc'},{id:'asc'}],take:100})
   const moderated=await loadServiceAreaModeration(db,stored)
   if(!moderated)throw errors.conflict('Community search temporarily exceeds pilot capacity.')
   const items=mergeModeratedServiceAreas(moderated,stored,[]).map(localityProjection)
   return jsonOk({items,regions:GHANA_REGIONS,locationMode:'COMMUNITY_ANCHOR_ONLY'},{headers})
  }
  const places=searchPublicLocalities(q,region,40)
  const stored=await db.serviceArea.findMany({where:{country:'GH',...(region?{region}:{}),...(q?{OR:[{name:{contains:q,mode:'insensitive'}},...places.map(p=>({region:p.region,name:{equals:p.name,mode:'insensitive' as const}}))]}:{})},select:projection,orderBy:[{region:'asc'},{name:'asc'},{id:'asc'}],take:200})
  const moderated=await loadServiceAreaModeration(db,[...stored,...places])
  if(!moderated)throw errors.conflict('Community search temporarily exceeds pilot capacity.')
  const items=mergeModeratedServiceAreas(moderated,stored,places).slice(0,50).map(localityProjection)
  return jsonOk({items,regions:GHANA_REGIONS,locationMode:'COMMUNITY_ANCHOR_ONLY',attribution:'GeoNames (CC BY 4.0)'},{headers})
 })
}
export async function POST(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'service-area-position',20,60000)
  let pin
  const raw=await readJson(req)
  if(raw&&typeof raw==='object'&&'country' in raw){
   try{return jsonOk({items:nearestWorldLocalities(parseWorldPin(raw)),regions:[],locationMode:'REGISTRATION_ONLY',attribution:'GeoNames (CC BY 4.0)'},{headers})}
   catch{throw errors.badRequest('Choose an approximate public location in the selected country.')}
  }
  try{pin=coarseGhanaPin(raw)}catch{throw errors.badRequest('Choose an approximate location in Ghana.')}
  const places=nearestPublicLocalities(pin,20)
  const stored=await db.serviceArea.findMany({where:{country:'GH',OR:[{latitude:{gte:pin.latitude-.12,lte:pin.latitude+.12},longitude:{gte:pin.longitude-.12,lte:pin.longitude+.12}},...places.map(p=>({region:p.region,name:{equals:p.name,mode:'insensitive' as const}}))]},select:projection,take:1000})
  const moderated=await loadServiceAreaModeration(db,[...stored,...places])
  if(!moderated)throw errors.conflict('Community search temporarily exceeds pilot capacity.')
  const items=mergeModeratedServiceAreas(moderated,stored,places).map(a=>({a,km:localityDistance(pin,a)})).filter(x=>x.km<=10).sort((a,b)=>a.km-b.km).slice(0,8).map(x=>localityProjection(x.a))
  return jsonOk({items,regions:GHANA_REGIONS,locationMode:'COMMUNITY_ANCHOR_ONLY',attribution:'GeoNames (CC BY 4.0)'},{headers})
 })
}
