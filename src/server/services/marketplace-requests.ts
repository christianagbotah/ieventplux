import {purchaseRequestNotificationLink} from '../marketplace-request-policy'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {errors} from '@/server/api'
import {publishNotification} from './notify'
import {checkoutDraftEnabled} from '../marketplace-checkout-draft-policy'
import {isReadOnlyQaCatalogueStore} from '../qa-fixture-policy'
import {checkoutDraftView} from './marketplace-checkout-drafts'
import {holdPilotEnabled} from '../marketplace-hold-policy'
import type {Notification} from '@prisma/client'
import {buildMarketplaceQuote,MarketplaceQuoteError} from '@/server/marketplace-quote-policy'
import {assertReviewedPrices,parsePurchaseRequest,parseRequestDecision,decisionAllowed,requestNotification} from '@/server/marketplace-request-policy'

const requestSelect={id:true,status:true,totalMinor:true,currency:true,unitCount:true,items:true,createdAt:true} as const

/** Exact request lookup, including older history and unavailable storefronts. */
export async function getPurchaseRequest(id:string,userId:string){
 const row=await db.marketplacePurchaseRequest.findFirst({where:{id,OR:[{buyerId:userId},{store:{ownerId:userId}}]},select:{...requestSelect,buyerId:true,store:{select:{slug:true,name:true,ownerId:true}},stockHold:{select:{id:true,status:true,expiresAt:true,releasedAt:true,checkoutDraft:{select:checkoutDraftView}}}}})
 if(!row)throw errors.notFound('Purchase request not found.')
 const {buyerId,store,...request}=row
 return {request:{...request,store:{slug:store.slug,name:store.name}},seller:buyerId!==userId&&store.ownerId===userId,stockHoldEnabled:holdPilotEnabled(process.env),checkoutDraftEnabled:checkoutDraftEnabled(process.env),checkoutEnabled:false,paymentCollected:false}
}

export async function listPurchaseRequests(slug:string,userId:string){
  const store=await db.marketplaceStore.findUnique({where:{slug},select:{id:true,ownerId:true}})
  if(!store)throw errors.notFound('Store not found.')
  const seller=store.ownerId===userId
  const requests=await db.marketplacePurchaseRequest.findMany({
    where:{storeId:store.id,...(seller?{}:{buyerId:userId})},
    select:{...requestSelect,stockHold:{select:{id:true,status:true,expiresAt:true,releasedAt:true,checkoutDraft:{select:checkoutDraftView}}}},orderBy:[{createdAt:'desc'},{id:'desc'}],take:50,
  })
  return {requests,seller,checkoutEnabled:false,inventoryReserved:false,stockHoldEnabled:holdPilotEnabled(process.env),checkoutDraftEnabled:checkoutDraftEnabled(process.env)}
}

export async function createPurchaseRequest(slug:string,userId:string,raw:unknown){
  const input=parsePurchaseRequest(raw)
  try{
    const {result,notice}=await db.$transaction(async tx=>{
      const store=await tx.marketplaceStore.findUnique({where:{slug},select:{id:true,status:true,deletedAt:true,ownerId:true,currency:true}})
      if(!store)throw errors.notFound('Store not found.')
      if(isReadOnlyQaCatalogueStore(store.id))throw errors.forbidden('This is a demonstration catalogue. Products are not available for purchase.')
      if(store.ownerId===userId)throw errors.forbidden('Sellers cannot submit requests to their own store.')
      const key={buyerId:userId,storeId:store.id,requestKey:input.requestKey}
      const prior=await tx.marketplacePurchaseRequest.findUnique({where:{buyerId_storeId_requestKey:key},select:{...requestSelect,fingerprint:true}})
      if(prior){
        if(prior.fingerprint!==input.fingerprint)throw errors.conflict('This request key was used with different items.')
        const {fingerprint:_fingerprint,...request}=prior
        void _fingerprint
        return {result:{request,replayed:true},notice:null}
      }
      if(store.deletedAt||store.status!=='ACTIVE')throw errors.notFound('Store is unavailable.')
      const variants=await tx.marketplaceVariant.findMany({
        where:{storeId:store.id,id:{in:input.items.map(i=>i.variantId)},active:true,
          product:{status:'ACTIVE',deletedAt:null,productKind:'GOODS'}},
        select:{id:true,sku:true,title:true,priceMinor:true,currency:true,stockOnHand:true,stockReserved:true,
          product:{select:{id:true,name:true,status:true,productKind:true,deletedAt:true}}},
      })
      let quote
      try{quote=buildMarketplaceQuote(input.items,variants,store.currency);assertReviewedPrices(input,quote)}
      catch(e){if(e instanceof MarketplaceQuoteError)throw errors.conflict(e.message);throw e}
      const request=await tx.marketplacePurchaseRequest.create({data:{
        ...key,fingerprint:input.fingerprint,currency:quote.currency,totalMinor:quote.totalMinor,unitCount:quote.unitCount,
        items:quote.items.map(({variantId,sku,variantTitle,productId,productName,quantity,unitPriceMinor,lineMinor,currency})=>
          ({variantId,sku,variantTitle,productId,productName,quantity,unitPriceMinor,lineMinor,currency})),
      },select:requestSelect})
      await tx.auditLog.create({data:{actorUserId:userId,actorLabel:'marketplace-buyer',action:'marketplace.request.create',
        entityType:'MarketplacePurchaseRequest',entityId:request.id,after:JSON.stringify({storeId:store.id,totalMinor:quote.totalMinor})}})
      const notice=await tx.notification.create({data:{userId:store.ownerId,...requestNotification('REQUESTED'),link:purchaseRequestNotificationLink(request.id)}})
      return {result:{request,replayed:false},notice}
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
    if(notice)await publishNotification(notice)
    return result
  }catch(e){
    if(e&&typeof e==='object'&&'code' in e&&(e.code==='P2002'||e.code==='P2034'))
      throw errors.conflict('Request conflicted. Retry using the same request key.')
    throw e
  }
}

/** Acknowledgement is not order confirmation; no inventory or financial mutation. */
export async function decidePurchaseRequest(id:string,userId:string,raw:unknown){
 const next=parseRequestDecision(raw)
 try{
  const {result,notice}=await db.$transaction(async tx=>{
   const row=await tx.marketplacePurchaseRequest.findUnique({where:{id},select:{...requestSelect,buyerId:true,
     stockHold:{select:{status:true}},store:{select:{ownerId:true,status:true,deletedAt:true,slug:true}}}})
   if(!row)throw errors.notFound('Purchase request not found.')
   const role=row.store.ownerId===userId?'seller':row.buyerId===userId?'buyer':null
   if(!role)throw errors.notFound('Purchase request not found.')
   if((role==='seller'&&next==='WITHDRAWN')||(role==='buyer'&&next!=='WITHDRAWN'))throw errors.forbidden('This decision is not available to your role.')
   if(role==='seller'&&(row.store.deletedAt||row.store.status==='SUSPENDED'))throw errors.conflict('This store cannot respond to requests.')
   if(!decisionAllowed(role,row.status,next))throw errors.conflict('This request has already been resolved. Refresh the request list.')
   if(row.stockHold?.status==='HELD'&&row.status!==next)throw errors.conflict('Release the temporary stock reservation before changing the request.')
   let notice:Notification|null=null
   if(row.status!==next){
    const changed=await tx.marketplacePurchaseRequest.updateMany({where:{id,status:row.status},data:{status:next}})
    if(changed.count!==1)throw errors.conflict('Request changed elsewhere. Refresh and try again.')
    await tx.auditLog.create({data:{actorUserId:userId,actorLabel:'marketplace-'+role,
      action:'marketplace.request.decision',entityType:'MarketplacePurchaseRequest',entityId:id,
      before:JSON.stringify({status:row.status}),after:JSON.stringify({status:next})}})
    notice=await tx.notification.create({data:{userId:role==='seller'?row.buyerId:row.store.ownerId,
      ...requestNotification(next),link:purchaseRequestNotificationLink(id)}})
   }
   const request=await tx.marketplacePurchaseRequest.findUniqueOrThrow({where:{id},select:requestSelect})
   return {result:{request,checkoutEnabled:false,inventoryReserved:false},notice}
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  if(notice)await publishNotification(notice)
  return result
 }catch(e){
  if(e&&typeof e==='object'&&'code' in e&&e.code==='P2034')throw errors.conflict('Request changed elsewhere. Refresh and try again.')
  throw e
 }
}

/** Private cross-store history; caller identity is always derived from the session. */
export async function listMarketplaceActivity(userId:string,role:'buyer'|'seller',cursor:string|null=null){
 const scope:Prisma.MarketplacePurchaseRequestWhereInput=role==='buyer'?{buyerId:userId}:{store:{ownerId:userId}}
 if(cursor!==null&&!/^[a-zA-Z0-9_-]{1,100}$/.test(cursor))throw errors.badRequest('Invalid purchase history cursor.')
 return db.$transaction(async tx=>{
 const anchor=cursor?await tx.marketplacePurchaseRequest.findFirst({where:{AND:[scope,{id:cursor}]},select:{id:true,createdAt:true}}):null
 if(cursor&&!anchor)throw errors.badRequest('Purchase history changed. Return to the latest requests.')
 const requests=await tx.marketplacePurchaseRequest.findMany({
  where:anchor?{AND:[scope,{OR:[{createdAt:{lt:anchor.createdAt}},{createdAt:anchor.createdAt,id:{lt:anchor.id}}]}]}:scope,
  select:{...requestSelect,store:{select:{slug:true,name:true}},stockHold:{select:{id:true,status:true,expiresAt:true,releasedAt:true,checkoutDraft:{select:checkoutDraftView}}}},
  orderBy:[{createdAt:'desc'},{id:'desc'}],take:51,
 })
 return {requests:requests.slice(0,50),hasMore:requests.length>50,nextCursor:requests.length>50?requests[49].id:null,role,checkoutEnabled:false as const}
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}

