import {hasVerifiedSignInContact,verifiedContactSelect} from '@/server/identity-contact'
import {NextRequest} from 'next/server'
import {randomBytes} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,rateLimit,readJson,errors} from '@/server/api'
import {parsePresenceAction,presenceEligible,presenceDeadline} from '@/server/service-presence-policy'
import {nearestPublicLocalities,localityDistance} from '@/server/service-location-catalogue'
import {resolveServiceLocality} from '@/server/service-location-resolution'
type Context={params:Promise<{id:string}>}
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store'}
export async function PATCH(req:NextRequest,ctx:Context){
 return handle(async()=>{
  const user=await requireUser(),{id}=await ctx.params
  await rateLimit(req,'provider-community-presence',30,60000)
  let input
  try{input=parsePresenceAction(await readJson(req))}catch{throw errors.badRequest('Choose explicit current-community sharing with an approximate GPS location.')}
  try{return await db.$transaction(async tx=>{
   const p=await tx.serviceProviderProfile.findFirst({where:{id,ownerId:user.id},include:{owner:{select:{status:true,...verifiedContactSelect,deletedAt:true}},areaConsent:{include:{area:true}},livePresence:true}})
   if(!p)throw errors.notFound('Provider not found.')
   if(input.action==='STOP'){
    await tx.providerServicePresence.deleteMany({where:{providerId:id,sessionId:input.sessionId}})
    return jsonOk({stopped:true},{headers})
   }
   const now=new Date()
   if(p.owner.status!=='ACTIVE'||!hasVerifiedSignInContact(p.owner)||p.owner.deletedAt||!presenceEligible(p,now)||!p.areaConsent||p.areaConsent.revokedAt||p.areaConsent.consentedAt>now||!p.areaConsent.area.active||p.areaConsent.area.country!=='GH')throw errors.forbidden('An approved published Ghana service, active community consent and current availability are required.')
   const old=p.livePresence
   if(input.action==='HEARTBEAT'&&(!old||old.sessionId!==input.sessionId||old.expiresAt<=now))throw errors.conflict('Sharing expired. Start again explicitly.')
   if(input.action==='START'&&old&&old.expiresAt>now)throw errors.conflict('A sharing session is already active. Stop it or allow it to expire.')
   const startedAt=input.action==='START'?now:old!.startedAt
   const expiresAt=presenceDeadline(startedAt,now,p.availableUntil!)
   if(!expiresAt)throw errors.conflict('Sharing period expired.')
   // Never persist device coordinates. Match a public populated-place centroid
   // within 3 km; an inactive moderated anchor must not be bypassed.
   const candidate=nearestPublicLocalities(input.pin,1)[0]
   if(!candidate||localityDistance(input.pin,candidate)>3)throw errors.conflict('No public community near this approximate location.')
   const area=await resolveServiceLocality(tx,candidate.id,true)
   if(!area||localityDistance(input.pin,area)>3)throw errors.conflict('Current community unavailable.')
   const sessionId=input.action==='START'?randomBytes(16).toString('hex'):input.sessionId
   const data={sessionId,areaId:area.id,startedAt,lastSeenAt:now,expiresAt}
   if(input.action==='START')await tx.providerServicePresence.upsert({where:{providerId:id},create:{providerId:id,...data},update:data})
   else if((await tx.providerServicePresence.updateMany({where:{providerId:id,sessionId,expiresAt:{gt:now}},data})).count!==1)throw errors.conflict('Sharing stopped.')
   return jsonOk({sessionId,community:area.name,expiresAt:expiresAt.toISOString()},{headers})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2002','P2034'].includes(String(e.code)))throw errors.conflict('Sharing changed. Retry if still available.');throw e}
 })
}
