import {NextRequest} from 'next/server'
import {errors,handle,jsonOk,rateLimit,requireUser} from '@/server/api'
import {listMarketplaceActivity} from '@/server/services/marketplace-requests'
export async function GET(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  const expected=req.nextUrl.searchParams.get('expectedUserId');if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh purchase requests.')
  await rateLimit(req,'marketplace-activity',60,60000)
  const role=req.nextUrl.searchParams.get('role')??'buyer'
  if(role!=='buyer'&&role!=='seller')throw errors.badRequest('Invalid activity role.')
  return jsonOk(await listMarketplaceActivity(user.id,role,req.nextUrl.searchParams.get('cursor')),{headers:{'Cache-Control':'private, no-store'}})
 })
}
