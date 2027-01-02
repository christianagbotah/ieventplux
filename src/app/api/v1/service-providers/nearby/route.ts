import {verifiedContactWhere} from '@/server/identity-contact'
import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit,errors} from '@/server/api'
import {SERVICE_CATEGORIES,publicProvider,AVAILABILITY_MAX_MS} from '@/server/service-directory-policy'
import {discoveryRecord} from '@/server/service-provider-lifecycle'
import {resolveServiceLocality,loadServiceAreaModeration,canonicalServiceArea} from '@/server/service-location-resolution'
import {addCommunityGroup,coarseCommunityPoint,parseNearbyMode,matchesNearbyMode,type CommunityMapGroup} from '../../../../../../mobile/src/lib/service-community-map'
import {matchServiceArea,parseServiceSearchRadius} from '@/server/provider-location-policy'
export const dynamic='force-dynamic'
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'provider-nearby',30,60000)
  const areaId=req.nextUrl.searchParams.get('areaId')||'',category=req.nextUrl.searchParams.get('category')||''
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(areaId)||(category&&!SERVICE_CATEGORIES.some(c=>c.id===category)))throw errors.badRequest('Choose a catalogue community.')
  const mode=parseNearbyMode(req.nextUrl.searchParams.get('mode'))
  if(!mode)throw errors.badRequest('Choose a supported availability filter.')
  const radius=parseServiceSearchRadius(req.nextUrl.searchParams.get('radiusKm'))
  if(radius===null)throw errors.badRequest('Choose a search radius of 5, 10 or 25 km.')
  const result=await db.$transaction(async tx=>{
   const anchor=await resolveServiceLocality(tx,areaId)
   if(!anchor)throw errors.notFound('Community unavailable.')
   const now=new Date(),freshAfter=new Date(now.getTime()-AVAILABILITY_MAX_MS)
   // Bound the indexed geographic candidate window before evaluating distance.
   // Ghana pilot only; no arbitrary caller GPS coordinates or exact distances.
   const areas=await tx.serviceArea.findMany({where:{country:'GH',active:true,latitude:{gte:anchor.latitude-.3,lte:anchor.latitude+.3},longitude:{gte:anchor.longitude-.3,lte:anchor.longitude+.3}},take:501,orderBy:{id:'asc'}})
   if(areas.length>500)throw errors.conflict('Community search temporarily exceeds pilot capacity.')
   const moderated=await loadServiceAreaModeration(tx,areas)
   if(!moderated)throw errors.conflict('Community search temporarily exceeds pilot capacity.')
   const eligibleAreas=areas.filter(a=>{const state=canonicalServiceArea(moderated,a);return state.status==='AVAILABLE'&&state.area.id===a.id})
   const matches=new Map(eligibleAreas.flatMap(a=>{const m=matchServiceArea({areaId:a.id,country:a.country,consentedAt:now,revokedAt:null},a,anchor,now,radius);return m?[[a.id,m.distanceBandKm] as const]:[]}))
   // Take nearest community-distance band first, then fill remaining slots from wider bands.
   // At most 14 occupied bands for the supported radii; never rank by device GPS.
   const groups=new Map<string,CommunityMapGroup>()
   const items: Array<NonNullable<ReturnType<typeof publicProvider>> & {region:string;distanceBandKm:number;proximity:NonNullable<ReturnType<typeof matchServiceArea>>['proximity'];locationMode:'CURRENT_COMMUNITY'|'REGISTERED_COMMUNITY'}>=[]
   for(const distanceBandKm of [...new Set(matches.values())].sort((a,b)=>a-b)){
    const ids=[...matches].filter(([,band])=>band===distanceBandKm).map(([id])=>id)
    const remaining=100-items.length
    if(!ids.length||remaining<=0)continue
    const rows=await tx.serviceProviderProfile.findMany({where:{country:'GH',category:{in:SERVICE_CATEGORIES.filter(c=>!c.regulated&&(!category||c.id===category)).map(c=>c.id)},published:true,reviewStatus:'APPROVED',jurisdictionApproved:true,owner:{status:'ACTIVE',deletedAt:null,...verifiedContactWhere},areaConsent:{is:{revokedAt:null,consentedAt:{lte:now},area:{active:true,country:'GH'}}},...(mode!=='ALL'?{availabilityState:'AVAILABLE',availableUntil:{gt:now},lastConfirmedAt:{gte:freshAfter,lte:now}}:{}),OR:[
      {livePresence:{is:{expiresAt:{gt:now},areaId:{in:ids},area:{active:true,country:'GH'}}},availabilityState:'AVAILABLE',availableUntil:{gt:now},lastConfirmedAt:{gte:freshAfter,lte:now}},
      ...(mode==='CURRENT'?[]:[{areaConsent:{is:{areaId:{in:ids}}},OR:[{livePresence:{is:null}},{livePresence:{is:{expiresAt:{lte:now}}}},{availabilityState:{not:'AVAILABLE'}},{availableUntil:null},{availableUntil:{lte:now}},{lastConfirmedAt:null},{lastConfirmedAt:{lt:freshAfter}},{lastConfirmedAt:{gt:now}}]}])
     ]},include:{areaConsent:{include:{area:true}},livePresence:{include:{area:true}}},orderBy:[{lastConfirmedAt:{sort:'desc',nulls:'last'}},{id:'asc'}],take:remaining})
    for(const p of rows){
     const c=p.areaConsent
     if(!c?.area.active)continue
     const pub=publicProvider(discoveryRecord(p),'GH',now)
     const current=p.livePresence&&p.livePresence.expiresAt>now&&pub?.availability==='AVAILABLE'?p.livePresence:null
     const area=current?current.area:c.area
     if(!area.active)continue
     const m=matchServiceArea({areaId:area.id,country:area.country,consentedAt:c.consentedAt,revokedAt:c.revokedAt},area,anchor,now,radius)
     if(m&&m.distanceBandKm===distanceBandKm&&pub&&matchesNearbyMode(mode,pub.availability,current?'CURRENT_COMMUNITY':'REGISTERED_COMMUNITY')&&!items.some(x=>x.id===pub.id)){items.push({...pub,community:area.name,region:area.region,proximity:m.proximity,distanceBandKm:m.distanceBandKm,locationMode:current?'CURRENT_COMMUNITY':'REGISTERED_COMMUNITY'});addCommunityGroup(groups,area,p.category,pub.availability==='AVAILABLE')}
    }
   }
   return {items,area:{id:anchor.id,name:anchor.name,region:anchor.region},map:{anchor:{...coarseCommunityPoint(anchor),name:anchor.name},groups:[...groups.values()]}}
  },{isolationLevel:'RepeatableRead'})
  return jsonOk({...result,radiusKm:radius,mode,locationMode:'COMMUNITY_ANCHOR_WITH_OPTIONAL_FOREGROUND_PRESENCE',dispatchEnabled:false},{headers:{'Cache-Control':'no-store'}})
 })
}
