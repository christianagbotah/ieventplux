import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit,errors,readJson} from '@/server/api'
import {GHANA_REGIONS} from '@/server/service-area-catalogue-policy'
import {coarseGhanaPin,localityDistance,localityKey,localityProjection,nearestPublicLocalities,searchPublicLocalities} from '@/server/service-location-catalogue'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'no-store'}
const projection={id:true,name:true,region:true,country:true,active:true,latitude:true,longitude:true} as const
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'service-area-list',90,60000)
  const region=req.nextUrl.searchParams.get('region')||'',q=(req.nextUrl.searchParams.get('q')||'').trim()
  if((region&&!GHANA_REGIONS.some(r=>r===region))||q.length>100)throw errors.badRequest('Invalid community search.')
  const expanded=req.nextUrl.searchParams.get('includePublic')==='1'
  if(!expanded){const items=await db.serviceArea.findMany({where:{country:'GH',active:true,...(region?{region}:{}),...(q?{name:{contains:q,mode:'insensitive'}}:{})},select:{id:true,name:true,region:true,country:true},orderBy:[{region:'asc'},{name:'asc'},{id:'asc'}],take:100});return jsonOk({items,regions:GHANA_REGIONS,locationMode:'COMMUNITY_ANCHOR_ONLY'},{headers})}
  const places=searchPublicLocalities(q,region,40)
  const stored=await db.serviceArea.findMany({where:{country:'GH',...(region?{region}:{}),...(q?{OR:[{name:{contains:q,mode:'insensitive'}},...places.map(p=>({region:p.region,name:{equals:p.name,mode:'insensitive' as const}}))]}:{})},select:projection,orderBy:[{region:'asc'},{name:'asc'},{id:'asc'}],take:200})
  const keys=new Set(stored.map(localityKey))
  const items=[...stored.filter(a=>a.active),...places.filter(a=>!keys.has(localityKey(a)))].slice(0,50).map(localityProjection)
  return jsonOk({items,regions:GHANA_REGIONS,locationMode:'COMMUNITY_ANCHOR_ONLY',attribution:'GeoNames (CC BY 4.0)'},{headers})
 })
}
export async function POST(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'service-area-position',20,60000)
  let pin
  try{pin=coarseGhanaPin(await readJson(req))}catch{throw errors.badRequest('Choose an approximate location in Ghana.')}
  const places=nearestPublicLocalities(pin,20)
  const stored=await db.serviceArea.findMany({where:{country:'GH',OR:[{latitude:{gte:pin.latitude-.12,lte:pin.latitude+.12},longitude:{gte:pin.longitude-.12,lte:pin.longitude+.12}},...places.map(p=>({region:p.region,name:{equals:p.name,mode:'insensitive' as const}}))]},select:projection,take:1000})
  const keys=new Set(stored.map(localityKey))
  const items=[...stored.filter(a=>a.active),...places.filter(a=>!keys.has(localityKey(a)))].map(a=>({a,km:localityDistance(pin,a)})).filter(x=>x.km<=10).sort((a,b)=>a.km-b.km).slice(0,8).map(x=>localityProjection(x.a))
  return jsonOk({items,regions:GHANA_REGIONS,locationMode:'COMMUNITY_ANCHOR_ONLY',attribution:'GeoNames (CC BY 4.0)'},{headers})
 })
}
