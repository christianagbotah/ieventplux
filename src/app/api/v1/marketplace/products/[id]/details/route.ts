import {NextRequest} from 'next/server'
import {handle,jsonOk,requireUser,readJson,rateLimit,errors} from '@/server/api'
import {MarketplacePolicyError} from '@/server/marketplace-policy'
import {updateProductDetails} from '@/server/services/marketplace'
type Context={params:Promise<{id:string}>}
export async function PATCH(req:NextRequest,ctx:Context){return handle(async()=>{
 const {id}=await ctx.params,user=await requireUser()
 await rateLimit(req,'marketplace-product-details-'+user.id,20,60000)
 try{return jsonOk({product:await updateProductDetails(id,user.id,await readJson(req))},{headers:{'Cache-Control':'private, no-store'}})}
 catch(e){if(e instanceof MarketplacePolicyError)throw errors.badRequest(e.message);throw e}
})}
