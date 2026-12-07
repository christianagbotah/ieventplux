import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,readJson,rateLimit,errors} from '@/server/api'
type Context={params:Promise<{id:string}>}
export async function PATCH(req:NextRequest,ctx:Context){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the vacancy workspace.')
  await rateLimit(req,'job-listing-withdraw',10,60000)
  const {id}=await ctx.params,raw=await readJson(req)
  if(raw.action!=='WITHDRAW'||Object.keys(raw).length!==1)throw errors.badRequest('Only withdrawal is supported.')
  try{return await db.$transaction(async tx=>{
   const item=await tx.publicJobListing.findFirst({where:{id,org:{ownerId:user.id,deletedAt:null}}})
   if(!item)throw errors.notFound('Listing not found.')
   if(item.status==='WITHDRAWN')return jsonOk({item},{headers:{'Cache-Control':'private, no-store'}})
   const updated=await tx.publicJobListing.update({where:{id},data:{status:'WITHDRAWN',publishedAt:null}})
   await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:'job-publisher',action:'job-listing.withdraw',entityType:'PublicJobListing',entityId:id,before:JSON.stringify({status:item.status}),after:JSON.stringify({status:updated.status})}})
   await tx.moderationReport.updateMany({where:{targetType:'JOB_LISTING',targetId:id,status:{in:['OPEN','REVIEWING']}},data:{status:'ACTIONED',reviewedAt:new Date(),resolutionNote:'Vacancy withdrawn by owner'}})
   return jsonOk({item:updated},{headers:{'Cache-Control':'private, no-store'}})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code==='P2034')throw errors.conflict('Listing changed concurrently; retry.');throw e}
 })
}
