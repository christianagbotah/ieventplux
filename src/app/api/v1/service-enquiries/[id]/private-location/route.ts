import {hasVerifiedSignInContact,verifiedContactSelect} from '@/server/identity-contact'
import {NextRequest} from 'next/server'
import {randomBytes} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,rateLimit,readJson,errors} from '@/server/api'
import {nearestPublicLocalities} from '@/server/service-location-catalogue'
import {presenceEligible} from '@/server/service-presence-policy'
import {parsePrivateLocation,privateDeadline,sealPoint,openPoint} from '@/server/enquiry-private-location-policy'
import {localRouteOrigin,parseRouteDestination,requestRoadEstimate} from '@/server/private-road-estimate'
type Context={params:Promise<{id:string}>}
type Tx=Prisma.TransactionClient
type Lease={sessionId:string;ciphertext:string;startedAt:Date;lastSeenAt:Date;expiresAt:Date}
const headers={'Cache-Control':'private, no-store, max-age=0'}
export const dynamic='force-dynamic'
async function participant(tx:Tx,id:string,userId:string){
 const row=await tx.serviceEnquiry.findFirst({where:{id,OR:[{customerId:userId},{provider:{ownerId:userId}}]},include:{customer:{select:{status:true,deletedAt:true,...verifiedContactSelect}},provider:{include:{owner:{select:{status:true,deletedAt:true,...verifiedContactSelect}},areaConsent:{include:{area:true}}}}}})
 if(!row)throw errors.notFound('Enquiry not found.')
 return row
}
async function eligible(tx:Tx,row:Awaited<ReturnType<typeof participant>>,now:Date){
 const p=row.provider,c=row.customer,a=p.areaConsent
 if(row.status!=='QUOTE_ACCEPTED'||!row.quoteExpiresAt||row.quoteExpiresAt<=now||!presenceEligible(p,now)||!a||a.revokedAt||a.consentedAt>now||!a.area.active||a.area.country!=='GH'||[c,p.owner].some(u=>u.status!=='ACTIVE'||u.deletedAt||!hasVerifiedSignInContact(u)))return false
 return !await tx.userBlock.findFirst({where:{OR:[{blockerId:row.customerId,blockedId:p.ownerId},{blockerId:p.ownerId,blockedId:row.customerId}]}})
}
async function lease(tx:Tx,id:string){return (await tx.$queryRaw<Lease[]>`SELECT "sessionId","ciphertext","startedAt","lastSeenAt","expiresAt" FROM "EnquiryPrivateLocation" WHERE "enquiryId"=${id}`)[0]}
function expected(req:NextRequest,id:string){if(req.nextUrl.searchParams.get('expectedUserId')!==id)throw errors.conflict('Your account changed. Reopen this enquiry.')}
async function transact<T>(fn:(tx:Tx)=>Promise<T>){
 try{return await db.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2002','P2034'].includes(String(e.code)))throw errors.conflict('Sharing changed. Retry explicitly.');throw e}
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),{id}=await ctx.params;expected(req,user.id)
 await rateLimit(req,'private-enquiry-location-read',120,60_000)
 return transact(async tx=>{
  const row=await participant(tx,id,user.id)
  if(row.customerId!==user.id)throw errors.forbidden('Only the enquiry customer may view the shared location.')
  const now=new Date(),none=()=>jsonOk({point:null,expiresAt:null},{headers})
  if(!await eligible(tx,row,now)){await tx.$executeRaw`DELETE FROM "EnquiryPrivateLocation" WHERE "enquiryId"=${id}`;return none()}
  const l=await lease(tx,id)
  if(!l||l.expiresAt<=now||l.lastSeenAt>now)return none()
  try{const point=openPoint(l.ciphertext,process.env.APP_SECRET??'',id,l.sessionId,now.getTime());const landmarks=nearestPublicLocalities(point,12).map(({name,latitude,longitude})=>({name,latitude,longitude}));return jsonOk({point,landmarks,expiresAt:l.expiresAt.toISOString(),canEstimateRoad:!!localRouteOrigin(process.env.PRIVATE_OSRM_ORIGIN)},{headers})}
  catch{return none()}
 })
})}
export async function PATCH(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),{id}=await ctx.params;expected(req,user.id)
 await rateLimit(req,'private-enquiry-location-write',30,60_000)
 let input
 try{input=parsePrivateLocation(await readJson(req),Date.now())}catch{throw errors.badRequest('Choose explicit foreground sharing with a fresh accurate location.')}
 return transact(async tx=>{
  const row=await participant(tx,id,user.id)
  if(row.provider.ownerId!==user.id||row.customerId===user.id)throw errors.forbidden('Only the assigned provider may share their location.')
  if(input.action==='STOP'){
   await tx.$executeRaw`DELETE FROM "EnquiryPrivateLocation" WHERE "enquiryId"=${id} AND "sessionId"=${input.sessionId}`
   return jsonOk({stopped:true},{headers})
  }
  const now=new Date()
  if(!await eligible(tx,row,now))throw errors.forbidden('An unexpired accepted quote, active verified participants, approved available provider and community consent are required.')
  const l=await lease(tx,id)
  if(input.action==='START'&&l&&l.expiresAt>now)throw errors.conflict('Sharing already active. Stop it or wait for expiry.')
  if(input.action==='HEARTBEAT'&&(!l||l.sessionId!==input.sessionId||l.expiresAt<=now))throw errors.conflict('Sharing expired. Start again explicitly.')
  const startedAt=input.action==='START'?now:l!.startedAt,sessionId=input.action==='START'?randomBytes(16).toString('hex'):input.sessionId
  const expiresAt=privateDeadline(startedAt,now,row.provider.availableUntil!,row.quoteExpiresAt!)
  if(!expiresAt)throw errors.conflict('Sharing period ended.')
  const ciphertext=sealPoint(input.point,process.env.APP_SECRET??'',id,sessionId)
  if(input.action==='START')await tx.$executeRaw`INSERT INTO "EnquiryPrivateLocation" ("enquiryId","sessionId","ciphertext","startedAt","lastSeenAt","expiresAt") VALUES (${id},${sessionId},${ciphertext},CAST(${startedAt.toISOString()} AS timestamp(3)),CAST(${now.toISOString()} AS timestamp(3)),CAST(${expiresAt.toISOString()} AS timestamp(3))) ON CONFLICT ("enquiryId") DO UPDATE SET "sessionId"=EXCLUDED."sessionId","ciphertext"=EXCLUDED."ciphertext","startedAt"=EXCLUDED."startedAt","lastSeenAt"=EXCLUDED."lastSeenAt","expiresAt"=EXCLUDED."expiresAt"`
  else if(await tx.$executeRaw`UPDATE "EnquiryPrivateLocation" SET "ciphertext"=${ciphertext},"lastSeenAt"=CAST(${now.toISOString()} AS timestamp(3)),"expiresAt"=CAST(${expiresAt.toISOString()} AS timestamp(3)) WHERE "enquiryId"=${id} AND "sessionId"=${sessionId} AND "expiresAt">CAST(${now.toISOString()} AS timestamp(3))`!==1)throw errors.conflict('Sharing stopped.')
  return jsonOk({sessionId,expiresAt:expiresAt.toISOString()},{headers})
 })
})}

// This action is never part of the recurring location poll. The customer
// consents to one foreground fix; neither that input nor the route is stored.
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),{id}=await ctx.params;expected(req,user.id)
 await rateLimit(req,'private-enquiry-road-estimate',8,60_000)
 let destination
 try{destination=parseRouteDestination(await readJson(req),Date.now())}catch{throw errors.badRequest('Choose a fresh, accurate location for this one road estimate.')}
 const origin=localRouteOrigin(process.env.PRIVATE_OSRM_ORIGIN)
 const sharing=()=>transact(async tx=>{
  const row=await participant(tx,id,user.id)
  if(row.customerId!==user.id)throw errors.forbidden('Only the enquiry customer may request an estimate.')
  const now=new Date()
  if(!await eligible(tx,row,now))return null
  const l=await lease(tx,id)
  return l&&l.expiresAt>now&&l.lastSeenAt<=now?l:null
 })
 const none=()=>jsonOk({estimate:null},{headers})
 const l=await sharing()
 if(!origin||!l)return none()
 let source
 try{source=openPoint(l.ciphertext,process.env.APP_SECRET??'',id,l.sessionId,Date.now())}catch{return none()}
 if(source.capturedAt<Date.now()-30_000)return none()
 const estimate=await requestRoadEstimate(origin,source,destination)
 if(!estimate)return none()
 // Recheck consent/authorization and the lease after the local network call.
 const current=await sharing()
 if(!current||current.sessionId!==l.sessionId)return none()
 const expiresAt=Math.min(l.expiresAt.getTime(),current.expiresAt.getTime(),source.capturedAt+30_000,destination.capturedAt+30_000)
 return expiresAt>Date.now()?jsonOk({estimate:{...estimate,expiresAt:new Date(expiresAt).toISOString()}},{headers}):none()
})}
