import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit} from '@/server/api'
import {jobPublicWhere} from '@/server/job-listing-policy'
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'discovery-jobs',60,60000)
  const cursor=req.nextUrl.searchParams.get('cursor')
  const where=jobPublicWhere(new Date())
  const items=await db.publicJobListing.findMany({where, ...(cursor?{cursor:{id:cursor},skip:1}:{}),orderBy:[{publishedAt:'desc'},{id:'desc'}],take:13,select:{id:true,title:true,city:true,country:true,employmentType:true,closesAt:true,org:{select:{name:true,slug:true,logoUrl:true}}}})
  return jsonOk({items:items.slice(0,12),nextCursor:items.length>12?items[11]?.id??null:null})
 })
}
