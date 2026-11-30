import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,rateLimit} from '@/server/api'
import {SERVICE_CATEGORIES,publicProvider} from '@/server/service-directory-policy'
import {discoveryRecord} from '@/server/service-provider-lifecycle'
import {featuredProvider} from '@/server/featured-service-policy'
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'featured-services',60,60000)
  const now=new Date()
  const rows=await db.serviceProviderProfile.findMany({where:{country:'GH',category:{in:SERVICE_CATEGORIES.filter(c=>!c.regulated).map(c=>c.id)},published:true,reviewStatus:'APPROVED',jurisdictionApproved:true,featuredUntil:{gt:now},owner:{status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}}},include:{owner:{select:{status:true,deletedAt:true,emailVerifiedAt:true}}},orderBy:[{featuredUntil:'asc'},{id:'asc'}],take:8})
  const items=rows.filter(p=>featuredProvider(p,now)).flatMap(p=>{const item=publicProvider(discoveryRecord(p),'GH',now);return item?[item]:[]})
  return jsonOk({items,billingEnabled:false},{headers:{'Cache-Control':'no-store'}})
 })
}
