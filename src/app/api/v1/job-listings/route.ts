import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,readJson,rateLimit,errors} from '@/server/api'
import {parseJobListing} from '@/server/job-listing-policy'
const privateHeaders={'Cache-Control':'private, no-store'}
export async function GET(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the vacancy workspace.')
  const params=req.nextUrl.searchParams
  const limit=Number(params.get('pageSize')??'50'),before=params.get('before')
  if(!Number.isSafeInteger(limit)||limit<1||limit>50||before!==null&&!/^[A-Za-z0-9_-]{1,128}$/.test(before))throw errors.badRequest('Invalid vacancy page.')
  const scope:Prisma.PublicJobListingWhereInput={org:{ownerId:user.id,deletedAt:null}}
  const anchor=before?await db.publicJobListing.findFirst({where:{AND:[scope,{id:before}]},select:{id:true,createdAt:true}}):null
  if(before&&!anchor)throw errors.badRequest('Vacancy page changed. Return to latest submissions.')
  const rows=await db.publicJobListing.findMany({where:anchor?{AND:[scope,{OR:[{createdAt:{lt:anchor.createdAt}},{createdAt:anchor.createdAt,id:{lt:anchor.id}}]}]}:scope,orderBy:[{createdAt:'desc'},{id:'desc'}],take:limit+1})
  const items=rows.slice(0,limit),hasMore=rows.length>limit
  return jsonOk({items,hasMore,nextCursor:hasMore?items[items.length-1]!.id:null},{headers:privateHeaders})
 })
}
export async function POST(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the vacancy workspace.')
  await rateLimit(req,'job-listing-submit',5,60000)
  let input
  try{input=parseJobListing(await readJson(req))}catch{throw errors.badRequest('Enter valid vacancy details and a closing date within 90 days.')}
  try{return await db.$transaction(async tx=>{
   const org=await tx.organization.findFirst({where:{id:input.orgId,ownerId:user.id,deletedAt:null,status:'ACTIVE',verifiedAt:{not:null},country:'GH',owner:{status:'ACTIVE',emailVerifiedAt:{not:null},deletedAt:null}},select:{id:true}})
   if(!org)throw errors.forbidden('An active verified organization owner is required.')
   const count=await tx.publicJobListing.count({where:{orgId:org.id,status:{in:['PENDING','PUBLISHED']},closesAt:{gt:new Date()}}})
   if(count>=20)throw errors.conflict('Close an existing vacancy before submitting another.')
   const item=await tx.publicJobListing.create({data:{...input,status:'PENDING'}})
   await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:'job-publisher',action:'job-listing.submit',entityType:'PublicJobListing',entityId:item.id,after:JSON.stringify({orgId:org.id,status:item.status})}})
   return jsonOk({item},{status:201,headers:privateHeaders})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code==='P2034')throw errors.conflict('Listing changed concurrently; retry.');throw e}
 })
}
