import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requirePlatformRole,requireElevated,rateLimit,readJson,errors} from '@/server/api'
import {parseServiceArea} from '@/server/service-area-catalogue-policy'
import {loadServiceAreaModeration,canonicalServiceArea} from '@/server/service-location-resolution'
export const dynamic='force-dynamic'
export async function GET(req:NextRequest){
 return handle(async()=>{
  const actor=await requirePlatformRole('admin:settings')
  const admin=await db.user.findUnique({where:{id:actor.id},select:{role:true,status:true,deletedAt:true}})
  if(admin?.role!=='SUPER_ADMIN'||admin.status!=='ACTIVE'||admin.deletedAt)throw errors.forbidden('Active super administrator required.')
  await rateLimit(req,'service-area-request-review-list',30,60000)
  const items=await db.serviceAreaRequest.findMany({where:{status:'PENDING'},select:{id:true,name:true,region:true,latitude:true,longitude:true,createdAt:true},orderBy:{createdAt:'asc'},take:100})
  return jsonOk({items},{headers:{'Cache-Control':'private, no-store'}})
 })
}
export async function PATCH(req:NextRequest){
 return handle(async()=>{
  await requirePlatformRole('admin:settings')
  const actor=await requireElevated()
  await rateLimit(req,'service-area-request-review',15,60000)
  const raw=await readJson(req)
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw errors.badRequest('Invalid review.')
  const x=raw as Record<string,unknown>
  if(typeof x.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(x.id)||!['APPROVE','REJECT'].includes(String(x.action)))throw errors.badRequest('Invalid review.')
  const id=x.id,approve=x.action==='APPROVE'
  if(Object.keys(x).length!==(approve?5:2))throw errors.badRequest('Unexpected review fields.')
  try{return await db.$transaction(async tx=>{
   const admin=await tx.user.findUnique({where:{id:actor.id},select:{role:true,status:true,deletedAt:true}})
   if(admin?.role!=='SUPER_ADMIN'||admin.status!=='ACTIVE'||admin.deletedAt)throw errors.forbidden('Active super administrator required.')
   const request=await tx.serviceAreaRequest.findUnique({where:{id}})
   if(!request||request.status!=='PENDING')throw errors.conflict('Request already reviewed or unavailable.')
   let areaId:string|null=null
   if(approve){
    let input
    try{input=parseServiceArea({name:request.name,region:request.region,latitude:x.latitude,longitude:x.longitude,attested:x.attested})}catch{throw errors.badRequest('Independently verify the public centroid before approval.')}
    const existing=canonicalServiceArea(await loadServiceAreaModeration(tx,[input]),input)
    if(existing.status==='BLOCKED')throw errors.conflict('Inactive or ambiguous catalogue entry requires separate moderation.')
    const area=existing.status==='AVAILABLE'?existing.area:await tx.serviceArea.create({data:{...input,createdBy:actor.id}})
    areaId=area.id
   }
   const status=approve?'APPROVED':'REJECTED'
   await tx.serviceAreaRequest.update({where:{id},data:{status,reviewedAt:new Date(),reviewedBy:actor.id,areaId}})
   await tx.auditLog.create({data:{actorUserId:actor.id,actorLabel:'service-area-reviewer',action:'service-area.request.'+status.toLowerCase(),entityType:'ServiceAreaRequest',entityId:id,after:JSON.stringify({status,areaId})}})
   return jsonOk({status})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2002','P2034'].includes(String(e.code)))throw errors.conflict('Review changed; refresh and retry.');throw e}
 })
}
