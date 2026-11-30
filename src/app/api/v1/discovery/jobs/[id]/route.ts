import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit,errors} from '@/server/api'
import {jobPublicWhere} from '@/server/job-listing-policy'
type Context={params:Promise<{id:string}>}
export async function GET(req:NextRequest,ctx:Context){
 return handle(async()=>{
  await rateLimit(req,'discovery-job-detail',60,60000)
  const {id}=await ctx.params
  const item=await db.publicJobListing.findFirst({where:{...jobPublicWhere(new Date()),id},select:{id:true,title:true,description:true,city:true,country:true,employmentType:true,closesAt:true,applicationInstructions:true,org:{select:{name:true,slug:true,logoUrl:true}}}})
  if(!item)throw errors.notFound('Vacancy unavailable.')
  return jsonOk({item})
 })
}
