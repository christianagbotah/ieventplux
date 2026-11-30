import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requirePlatformRole,requireElevated,readJson,rateLimit,errors} from '@/server/api'
import {jobReviewTransition} from '@/server/job-listing-policy'
type Context={params:Promise<{id:string}>}
export async function PATCH(req:NextRequest,ctx:Context){
 return handle(async()=>{
  await requirePlatformRole('admin:settings')
  const actor=await requireElevated()
  await rateLimit(req,'job-listing-review',15,60000)
  const {id}=await ctx.params,raw=await readJson(req)
  if(Object.keys(raw).some(k=>!['action','reason'].includes(k)))throw errors.badRequest('Invalid review fields.')
  try{return await db.$transaction(async tx=>{
   const reviewer=await tx.user.findFirst({where:{id:actor.id,status:'ACTIVE',role:'SUPER_ADMIN',deletedAt:null},select:{id:true}})
   if(!reviewer)throw errors.forbidden('Active administrator required.')
   const item=await tx.publicJobListing.findUnique({where:{id},include:{org:{include:{owner:{select:{status:true,emailVerifiedAt:true,deletedAt:true}}}}}})
   if(!item)throw errors.notFound('Listing not found.')
   if(item.org.ownerId===actor.id||await tx.membership.findFirst({where:{orgId:item.orgId,userId:actor.id,acceptedAt:{not:null}},select:{id:true}}))throw errors.forbidden('Independent reviewer required.')
   if(raw.action==='DISMISS_REPORTS'){
    if(item.status!=='PUBLISHED'||typeof raw.reason!=='string'||raw.reason.trim().length<10||raw.reason.trim().length>500)throw errors.badRequest('A published vacancy and review reason are required.')
    const result=await tx.moderationReport.updateMany({where:{targetType:'JOB_LISTING',targetId:id,status:{in:['OPEN','REVIEWING']}},data:{status:'DISMISSED',reviewerId:actor.id,reviewedAt:new Date(),resolutionNote:raw.reason.trim()}})
    if(!result.count)throw errors.conflict('No open reports remain.')
    await tx.auditLog.create({data:{actorUserId:actor.id,actorLabel:'job-reviewer',action:'job-listing.dismiss-reports',entityType:'PublicJobListing',entityId:id,after:JSON.stringify({count:result.count,reason:raw.reason.trim()})}})
    return jsonOk({dismissed:result.count},{headers:{'Cache-Control':'private, no-store'}})
   }
   let decision
   try{decision=jobReviewTransition(item.status,raw.action,raw.reason,item.closesAt,new Date())}catch{throw errors.badRequest('Review requires an eligible listing and a reason.')}
   if(decision.status==='PUBLISHED'&&(item.org.status!=='ACTIVE'||!item.org.verifiedAt||item.org.deletedAt||item.org.country!=='GH'||item.org.owner.status!=='ACTIVE'||!item.org.owner.emailVerifiedAt||item.org.owner.deletedAt))throw errors.conflict('Employer is not eligible.')
   const updated=await tx.publicJobListing.update({where:{id},data:{status:decision.status,publishedAt:decision.publishedAt},select:{id:true,status:true,publishedAt:true}})
   await tx.auditLog.create({data:{actorUserId:actor.id,actorLabel:'job-reviewer',action:'job-listing.review',entityType:'PublicJobListing',entityId:id,before:JSON.stringify({status:item.status}),after:JSON.stringify({...updated,reason:decision.reason})}})
   if(decision.status==='REJECTED')await tx.moderationReport.updateMany({where:{targetType:'JOB_LISTING',targetId:id,status:{in:['OPEN','REVIEWING']}},data:{status:'ACTIONED',reviewerId:actor.id,reviewedAt:new Date(),resolutionNote:decision.reason}})
   return jsonOk({item:updated},{headers:{'Cache-Control':'private, no-store'}})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code==='P2034')throw errors.conflict('Listing changed concurrently; retry.');throw e}
 })
}
