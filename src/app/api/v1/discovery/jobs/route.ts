import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit} from '@/server/api'
import {jobPublicWhere} from '@/server/job-listing-policy'
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'discovery-jobs',60,60000)
  const items=await db.publicJobListing.findMany({where:jobPublicWhere(new Date()),orderBy:[{publishedAt:'desc'},{id:'desc'}],take:12,select:{id:true,title:true,city:true,country:true,employmentType:true,closesAt:true,org:{select:{name:true,slug:true,logoUrl:true}}}})
  return jsonOk({items})
 })
}
