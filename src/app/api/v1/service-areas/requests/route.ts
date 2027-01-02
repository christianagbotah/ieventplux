import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit,readJson,requireUser,errors} from '@/server/api'
import {searchPublicLocalities,localityKey} from '@/server/service-location-catalogue'
import {parseLocalityRequest} from '@/server/service-location-request-policy'
import {Prisma} from '@prisma/client'
import {loadServiceAreaModeration,canonicalServiceArea} from '@/server/service-location-resolution'
export const dynamic='force-dynamic'
export async function POST(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  await rateLimit(req,'service-area-request',6,60000)
  let input
  try{input=parseLocalityRequest(await readJson(req))}catch{throw errors.badRequest('Enter a public locality name and region; do not submit a private address.')}
  try{return await db.$transaction(async tx=>{
   const account=await tx.user.findUnique({where:{id:user.id},select:{status:true,deletedAt:true}})
   if(account?.status!=='ACTIVE'||account.deletedAt)throw errors.forbidden('Active account required.')
   const existing=canonicalServiceArea(await loadServiceAreaModeration(tx,[input]),input)
   if(existing.status==='AVAILABLE'||existing.status==='MISSING'&&searchPublicLocalities(input.name,input.region,40).some(a=>localityKey(a)===localityKey(input)))return jsonOk({status:'ALREADY_AVAILABLE'})
   const prior=await tx.serviceAreaRequest.findUnique({where:{region_normalizedName:{region:input.region,normalizedName:input.normalizedName}},select:{status:true}})
   if(prior)return jsonOk({status:prior.status==='PENDING'?'ALREADY_PENDING':'PREVIOUSLY_REVIEWED'})
   const item=await tx.serviceAreaRequest.create({data:{...input,createdBy:user.id},select:{id:true}})
   await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:'service-area-requester',action:'service-area.request',entityType:'ServiceAreaRequest',entityId:item.id}})
   return jsonOk({status:'PENDING'},{status:201})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2002','P2034'].includes(String(e.code)))throw errors.conflict('Location request changed. Refresh and retry.');throw e}
 })
}
