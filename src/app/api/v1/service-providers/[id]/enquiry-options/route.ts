import {verifiedContactSelect} from '@/server/identity-contact'
import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,rateLimit,errors} from '@/server/api'
import {canEnquireProvider,enquiryOptions} from '@/server/service-enquiry-options'
export const dynamic='force-dynamic'
const owner={select:{status:true,deletedAt:true,...verifiedContactSelect}} as const
export async function GET(req:NextRequest,ctx:{params:Promise<{id:string}>}){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId')
  if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the service workspace.')
  await rateLimit(req,'service-enquiry-options',60,60000)
  const {id}=await ctx.params
  const now=new Date()
  const anchor=await db.serviceProviderProfile.findUnique({where:{id},include:{owner}})
  if(!anchor||!canEnquireProvider(anchor,user.id,now))throw errors.notFound('Provider unavailable.')
  if(await db.userBlock.findFirst({where:{OR:[{blockerId:user.id,blockedId:anchor.ownerId},{blockerId:anchor.ownerId,blockedId:user.id}]},select:{blockerId:true}}))throw errors.notFound('Provider unavailable.')
  const profiles=await db.serviceProviderProfile.findMany({where:{ownerId:anchor.ownerId,country:'GH',published:true,reviewStatus:'APPROVED',jurisdictionApproved:true},include:{owner},orderBy:[{category:'asc'},{id:'asc'}],take:30})
  return jsonOk({items:enquiryOptions(anchor,profiles,user.id,now),bookingEnabled:false,paymentEnabled:false},{headers:{'Cache-Control':'private, no-store'}})
 })
}
