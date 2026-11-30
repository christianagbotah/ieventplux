import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit,errors} from '@/server/api'
import {jobPublicWhere} from '@/server/job-listing-policy'
import {jobSearchFilter} from '@/server/job-search-policy'
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'discovery-jobs',60,60000)
  const cursor=req.nextUrl.searchParams.get('cursor')
  let filter
  try{filter=jobSearchFilter(req.nextUrl.searchParams.get('q'))}catch{throw errors.badRequest('Search must be 80 characters or fewer.')}
  const where={AND:[jobPublicWhere(new Date()),filter]}
  if(cursor!==null&&(!/^[a-zA-Z0-9_-]{1,100}$/.test(cursor)||!await db.publicJobListing.findFirst({where:{...where,id:cursor},select:{id:true}})))throw errors.badRequest('Vacancy page changed. Refresh the list.')
  const items=await db.publicJobListing.findMany({where, ...(cursor?{cursor:{id:cursor},skip:1}:{}),orderBy:[{publishedAt:'desc'},{id:'desc'}],take:13,select:{id:true,title:true,city:true,country:true,employmentType:true,closesAt:true,org:{select:{name:true,slug:true,logoUrl:true}}}})
  return jsonOk({items:items.slice(0,12),nextCursor:items.length>12?items[11]?.id??null:null})
 })
}
