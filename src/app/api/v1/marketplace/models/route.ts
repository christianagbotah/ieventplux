import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,requireUser,rateLimit,errors,jsonOk} from '@/server/api'
import {MAX_SAVED_MODELS_PER_OWNER} from '@/server/marketplace-static-model-policy'

export async function GET(req:NextRequest){return handle(async()=>{
 const user=await requireUser()
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Account changed. Reload your model inventory.')
 await rateLimit(req,'marketplace-model-inventory-'+user.id,30,60000)
 // The normal quota is eight. A bounded list also supports cleanup of legacy
 // over-quota records; refreshing after removal reveals any remaining rows.
 const rows=await db.marketplaceStaticModel.findMany({
  where:{product:{store:{ownerId:user.id}}},
  orderBy:[{updatedAt:'desc'},{productId:'asc'}],take:101,
  select:{productId:true,revision:true,status:true,origin:true,byteSize:true,updatedAt:true,
   product:{select:{name:true,status:true,deletedAt:true,productKind:true,updatedAt:true,store:{select:{name:true,slug:true,status:true,deletedAt:true}}}}},
 })
 const models=rows.slice(0,100).map(({product,...model})=>({
  ...model,productName:product.name,productRevision:product.updatedAt.toISOString(),
  productStatus:product.status,storeName:product.store.name,
  inactive:!!(product.deletedAt||product.store.deletedAt||product.status==='ARCHIVED'||product.store.status==='SUSPENDED'||product.productKind!=='GOODS'),
 }))
 return jsonOk({models,limit:MAX_SAVED_MODELS_PER_OWNER,more:rows.length>100},{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
})}
