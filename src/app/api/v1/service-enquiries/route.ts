import {hasVerifiedSignInContact,verifiedContactSelect} from '@/server/identity-contact'
import {NextRequest} from 'next/server'
import {Prisma,type Notification} from '@prisma/client'
import {publishNotification} from '@/server/services/notify'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,readJson,rateLimit,errors} from '@/server/api'
import {parseEnquiry} from '@/server/service-enquiry-policy'
import {canEnquireProvider} from '@/server/service-enquiry-options'
export const dynamic='force-dynamic'
const select={id:true,providerId:true,customerId:true,description:true,community:true,status:true,quoteMinor:true,quoteNote:true,quoteExpiresAt:true,createdAt:true,provider:{select:{displayName:true,category:true}},customer:{select:{displayName:true}}} as const
export async function GET(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the service workspace.')
  const params=req.nextUrl.searchParams
  const limit=Number(params.get('pageSize')??'100'),cursor=params.get('before')
  if(!Number.isSafeInteger(limit)||limit<1||limit>100||cursor!==null&&!/^[A-Za-z0-9_-]{1,128}$/.test(cursor))throw errors.badRequest('Invalid enquiry page.')
  const scope:Prisma.ServiceEnquiryWhereInput={OR:[{customerId:user.id},{provider:{ownerId:user.id}}]}
  const anchor=cursor?await db.serviceEnquiry.findFirst({where:{AND:[scope,{id:cursor}]},select:{id:true,createdAt:true}}):null
  if(cursor&&!anchor)throw errors.badRequest('Invalid enquiry cursor. Return to latest enquiries.')
  const rows=await db.serviceEnquiry.findMany({where:anchor?{AND:[scope,{OR:[{createdAt:{lt:anchor.createdAt}},{createdAt:anchor.createdAt,id:{lt:anchor.id}}]}]}:scope,select,orderBy:[{createdAt:'desc'},{id:'desc'}],take:limit+1})
  const items=rows.slice(0,limit).map(({customerId,...row})=>({...row,role:customerId===user.id?'CUSTOMER':'PROVIDER'}))
  return jsonOk({items,hasMore:rows.length>limit,nextCursor:rows.length>limit?items[items.length-1]!.id:null,bookingEnabled:false,paymentEnabled:false},{headers:{'Cache-Control':'private, no-store'}})
 })
}
export async function POST(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the service workspace.')
  await rateLimit(req,'service-enquiry-create',10,60000)
  let input
  try{input=parseEnquiry(await readJson(req))}catch{throw errors.badRequest('Enter a service description and community.')}
  try{let notice:Notification|null=null
  const response=await db.$transaction(async tx=>{
   const customer=await tx.user.findUnique({where:{id:user.id},select:{status:true,deletedAt:true,...verifiedContactSelect}})
   if(customer?.status!=='ACTIVE'||customer.deletedAt||!hasVerifiedSignInContact(customer))throw errors.forbidden('Active verified account required.')
   const p=await tx.serviceProviderProfile.findUnique({where:{id:input.providerId},include:{owner:{select:{status:true,deletedAt:true,...verifiedContactSelect}}}})
   if(!p||!canEnquireProvider(p,user.id,new Date()))throw errors.notFound('Provider unavailable.')
   const blocked=await tx.userBlock.findFirst({where:{OR:[{blockerId:user.id,blockedId:p.ownerId},{blockerId:p.ownerId,blockedId:user.id}]}})
   if(blocked)throw errors.notFound('Provider unavailable.')
   const key={providerId:p.id,customerId:user.id,requestKey:input.requestKey}
   const prior=await tx.serviceEnquiry.findUnique({where:{providerId_customerId_requestKey:key},select:{id:true,description:true,community:true,status:true}})
   if(prior){
    if(prior.description!==input.description||prior.community!==input.community)throw errors.conflict('Request key already used for different details.')
    return jsonOk({id:prior.id,status:prior.status,replayed:true,bookingEnabled:false,paymentEnabled:false},{headers:{'Cache-Control':'private, no-store'}})
   }
   const existing=await tx.serviceEnquiry.count({where:{customerId:user.id,providerId:p.id,status:{in:['REQUESTED','QUOTED']}}})
   if(existing>=3)throw errors.conflict('Too many open enquiries with this provider.')
   const row=await tx.serviceEnquiry.create({data:{...key,description:input.description,community:input.community},select:{id:true,status:true}})
   notice=await tx.notification.create({data:{userId:p.ownerId,type:'SERVICE_ENQUIRY',title:'New service enquiry',body:'A customer has requested a quotation. Review it in your service workspace.',link:'#/services/enquiries'}})
   await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:'service-customer',action:'service-enquiry.create',entityType:'ServiceEnquiry',entityId:row.id,after:JSON.stringify({status:row.status})}})
   return jsonOk({...row,replayed:false,bookingEnabled:false,paymentEnabled:false},{status:201,headers:{'Cache-Control':'private, no-store'}})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  if(notice)await publishNotification(notice).catch(()=>{/* durable inbox remains available */})
  return response
  }catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2002','P2034'].includes(String(e.code)))throw errors.conflict('Enquiry changed; retry using the same request key.');throw e}
 })
}
