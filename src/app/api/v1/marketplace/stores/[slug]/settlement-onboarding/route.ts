import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,requireUser,errors,rateLimit} from '@/server/api'
import {ownedStore} from '@/server/services/marketplace'
type Context={params:Promise<{slug:string}>}
export async function POST(req:NextRequest,ctx:Context){
 return handle(async()=>{
  const user=await requireUser()
  await rateLimit(req,'marketplace-settlement-request',8,60000)
  const store=await ownedStore((await ctx.params).slug,user.id)
  const account=await db.user.findUnique({where:{id:user.id},select:{emailVerifiedAt:true,status:true}})
  if(!account||account.status!=='ACTIVE'||store.status==='SUSPENDED')throw errors.forbidden('An active account and eligible store are required.')
  if(!account.emailVerifiedAt)throw errors.emailVerificationRequired('Verify your email before requesting settlement onboarding.')
  const settlementStatus=await db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "MarketplaceStore" WHERE id=${store.id} FOR UPDATE`
   const current=await tx.marketplaceStore.findUnique({where:{id:store.id},select:{ownerId:true,status:true,deletedAt:true,country:true}})
   if(!current||current.ownerId!==user.id||current.deletedAt||current.status==='SUSPENDED'||current.country!=='GH')throw errors.forbidden('An eligible Ghana store is required.')
   const prefs=await tx.marketplacePaymentPreference.findUnique({where:{storeId:store.id}})
   if(!prefs||!['BANK','MOMO'].includes(prefs.destination)||(!prefs.mobileMoney&&!prefs.card))throw errors.badRequest('Save a settlement destination and an online payment method first.')
   const state=prefs.destination==='MOMO'?'MOMO_REVIEW_REQUIRED':'REQUESTED'
   const existing=await tx.marketplaceSettlementOnboarding.findUnique({where:{storeId:store.id}})
   if(existing)throw errors.conflict('A settlement onboarding request already exists.')
   await tx.marketplaceSettlementOnboarding.create({data:{storeId:store.id,requestedBy:user.id,state}})
   await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:'store-owner',action:'marketplace.settlement.request',entityType:'MarketplaceStore',entityId:store.id,after:JSON.stringify({state,destination:prefs.destination})}})
   return state
  })
  return jsonOk({settlementStatus,checkoutEnabled:false},{status:201,headers:{'Cache-Control':'private, no-store'}})
 })
}
