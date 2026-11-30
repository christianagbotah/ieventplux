import {NextRequest} from 'next/server'
import {handle,jsonOk,rateLimit} from '@/server/api'
import {publicProductTeasers} from '@/server/public-product-teasers'
export async function GET(req:NextRequest){
 return handle(async()=>{
  await rateLimit(req,'discovery-product-teasers',60,60000)
  return jsonOk({items:await publicProductTeasers()})
 })
}
