import {NextRequest} from 'next/server'
import {errors,handle,jsonOk,rateLimit,readJson,requireUser} from '@/server/api'
import {MarketplaceQuoteError} from '@/server/marketplace-quote-policy'
import {decidePurchaseRequest,getPurchaseRequest} from '@/server/services/marketplace-requests'
type Context={params:Promise<{id:string}>}
export async function GET(req:NextRequest,ctx:Context){
 return handle(async()=>{
  const user=await requireUser();const expected=req.nextUrl.searchParams.get('expectedUserId');if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the request.')
  await rateLimit(req,'marketplace-request-detail',60,60000)
  const {id}=await ctx.params
  return jsonOk(await getPurchaseRequest(id,user.id),{headers:{'Cache-Control':'private, no-store'}})
 })
}
export async function PATCH(req:NextRequest,ctx:Context){
 return handle(async()=>{
  const user=await requireUser();const expected=req.nextUrl.searchParams.get('expectedUserId');if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the request.')
  await rateLimit(req,'marketplace-request-decision',30,60000)
  const {id}=await ctx.params
  try{return jsonOk(await decidePurchaseRequest(id,user.id,await readJson<unknown>(req)),{headers:{'Cache-Control':'private, no-store'}})}
  catch(e){if(e instanceof MarketplaceQuoteError)throw errors.badRequest(e.message);throw e}
 })
}
