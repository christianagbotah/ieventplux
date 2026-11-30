import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,readJson,rateLimit,errors} from '@/server/api'
import {parseJobListing} from '@/server/job-listing-policy'
const privateHeaders={'Cache-Control':'private, no-store'}
export async function GET(){
 return handle(async()=>{
  const user=await requireUser()
  const items=await db.publicJobListing.findMany({where:{org:{ownerId:user.id,deletedAt:null}},orderBy:{createdAt:'desc'},take:50})
  return jsonOk({items},{headers:privateHeaders})
 })
}
export async function POST(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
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
