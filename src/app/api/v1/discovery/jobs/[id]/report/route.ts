import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,rateLimit,readJson,errors} from '@/server/api'
import {jobPublicWhere} from '@/server/job-listing-policy'
type Context={params:Promise<{id:string}>}
export async function POST(req:NextRequest,ctx:Context){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the vacancy workspace.')
  await rateLimit(req,'job-report',8,60000)
  const {id}=await ctx.params,body=await readJson(req)
  if(!body||Object.keys(body).some(k=>k!=='reason')||typeof body.reason!=='string'||!['FRAUD','SPAM','OFFENSIVE','OTHER'].includes(body.reason))throw errors.badRequest('Choose a report reason.')
  const reason=body.reason
  try{return await db.$transaction(async tx=>{
   const job=await tx.publicJobListing.findFirst({where:{...jobPublicWhere(new Date()),id},select:{id:true,org:{select:{ownerId:true}}}})
   if(!job)throw errors.notFound('Vacancy unavailable.')
   if(job.org.ownerId===user.id)throw errors.badRequest('Use withdrawal to remove your own vacancy.')
   const existing=await tx.moderationReport.findFirst({where:{reporterId:user.id,targetType:'JOB_LISTING',targetId:id,status:{in:['OPEN','REVIEWING']}},select:{id:true}})
   if(!existing)await tx.moderationReport.create({data:{reporterId:user.id,targetType:'JOB_LISTING',targetId:id,reason}})
   return jsonOk({reported:true},{headers:{'Cache-Control':'private, no-store'}})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code==='P2034')throw errors.conflict('Report changed concurrently; retry.');throw e}
 })
}
