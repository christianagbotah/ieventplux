import {createHash,randomUUID} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {errors} from '@/server/api'
import {MAX_SAVED_MODEL_BYTES,MAX_SAVED_MODELS_PER_OWNER,prepareSavedProductModel,requireApproximationReview,type ModelOrigin} from '../marketplace-static-model-policy'

const metadata={revision:true,status:true,origin:true,byteSize:true,updatedAt:true} as const
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex')
type Fence={expectedUserId:string;expectedProductRevision:Date;expectedModelRevision:string}
async function productForWrite(tx:Prisma.TransactionClient,id:string,userId:string,revision:Date,removal=false){
 const row=await tx.marketplaceProduct.findUnique({where:{id},select:{status:true,productKind:true,deletedAt:true,updatedAt:true,store:{select:{ownerId:true,status:true,deletedAt:true}}}})
 if(!row||(!removal&&(row.deletedAt||row.store.deletedAt)))throw errors.notFound('Product not found.')
 if(row.store.ownerId!==userId)throw errors.forbidden('Seller permission required.')
 if(!removal&&(row.store.status==='SUSPENDED'||row.status==='ARCHIVED'||row.productKind!=='GOODS'))throw errors.conflict('This product cannot manage a 3D model.')
 if(row.updatedAt.getTime()!==revision.getTime())throw errors.conflict('Product changed. Reload before editing its model.')
 return row
}
export async function checkModelWrite(id:string,userId:string,fence:Fence){
 if(userId!==fence.expectedUserId)throw errors.conflict('Account changed. Reload product.')
 await productForWrite(db,id,userId,fence.expectedProductRevision)
}
async function transaction<T>(run:(tx:Prisma.TransactionClient)=>Promise<T>){
 try{return await db.$transaction(run,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 catch(e){
  if(e&&typeof e==='object'&&'code'in e&&['P2034','P2002','P2025'].includes(String(e.code)))throw errors.conflict('Model changed elsewhere. Reload and try again.')
  throw e
 }
}
async function modelForWrite(tx:Prisma.TransactionClient,id:string,userId:string,fence:Fence,removal=false){
 if(userId!==fence.expectedUserId)throw errors.conflict('Account changed. Reload product.')
 const product=await productForWrite(tx,id,userId,fence.expectedProductRevision,removal)
 const current=await tx.marketplaceStaticModel.findUnique({where:{productId:id},select:metadata})
 if((current?.revision??'none')!==fence.expectedModelRevision)throw errors.conflict('Model changed elsewhere. Reload before editing.')
 return {product,current}
}
async function modelAudit(tx:Prisma.TransactionClient,id:string,userId:string,action:string,revision:string,origin?:string,reviewedApproximation=false,reviewedFrom?:string){
 await tx.auditLog.create({data:{actorUserId:userId,actorLabel:'store-owner',action,entityType:'MarketplaceProduct',entityId:id,after:JSON.stringify({modelRevision:revision,origin,reviewedApproximation,reviewedFrom})}})
}
export async function saveProductModel(id:string,userId:string,fence:Fence,raw:Uint8Array,origin:ModelOrigin){
 await checkModelWrite(id,userId,fence)
 const bytes=await prepareSavedProductModel(raw)
 const sha256=digest(bytes),revision=randomUUID()
 return transaction(async tx=>{
  const {current}=await modelForWrite(tx,id,userId,fence)
  if(!current&&await tx.marketplaceStaticModel.count({where:{product:{store:{ownerId:userId}}}})>=MAX_SAVED_MODELS_PER_OWNER)throw errors.conflict('Saved 3D model limit reached. Remove an existing model first.')
  const data={revision,status:'DRAFT',origin,bytes:Uint8Array.from(bytes),byteSize:bytes.length,sha256}
  const model=current
   ?await tx.marketplaceStaticModel.update({where:{productId:id,revision:current.revision},data,select:metadata})
   :await tx.marketplaceStaticModel.create({data:{productId:id,...data},select:metadata})
  await modelAudit(tx,id,userId,'marketplace.product.model.save',revision,origin)
  return model
 })
}
export async function setProductModelPublication(id:string,userId:string,fence:Fence,published:boolean,reviewedApproximation=false){
 return transaction(async tx=>{
  const {product,current}=await modelForWrite(tx,id,userId,fence)
  if(!current)throw errors.notFound('No saved model.')
  requireApproximationReview(current.origin,published,reviewedApproximation)
  if(published){
   const owner=await tx.user.findUnique({where:{id:userId},select:{status:true,emailVerifiedAt:true,deletedAt:true}})
   if(!owner||owner.status!=='ACTIVE'||owner.deletedAt||!owner.emailVerifiedAt)throw errors.forbidden('Verify your active seller account before publishing a model.')
   if(product.status!=='ACTIVE'||product.store.status!=='ACTIVE')throw errors.conflict('Publish the product and store first.')
  }
  const revision=randomUUID()
  const model=await tx.marketplaceStaticModel.update({where:{productId:id,revision:current.revision},data:{revision,status:published?'PUBLISHED':'DRAFT'},select:metadata})
  await modelAudit(tx,id,userId,published?'marketplace.product.model.publish':'marketplace.product.model.unpublish',revision,current.origin,published&&current.origin==='AI_ASSISTED'&&reviewedApproximation,published?current.revision:undefined)
  return model
 })
}
export async function removeProductModel(id:string,userId:string,fence:Fence){
 return transaction(async tx=>{
  const {current}=await modelForWrite(tx,id,userId,fence,true)
  if(!current)throw errors.notFound('No saved model.')
  await tx.marketplaceStaticModel.delete({where:{productId:id,revision:current.revision}})
  await modelAudit(tx,id,userId,'marketplace.product.model.remove',current.revision)
  return null
 })
}
/** Private drafts never share a public storage URL. Public access follows the
 * model, store, product and current seller lifecycle on every request. */
export async function getProductModel(id:string,userId:string|null,preview:boolean){
 const where:Prisma.MarketplaceStaticModelWhereInput={productId:id,product:{deletedAt:null,productKind:'GOODS',status:{not:'ARCHIVED'},store:{deletedAt:null,status:{not:'SUSPENDED'}}},OR:[
  ...(userId?[{product:{store:{ownerId:userId}}}]:[]),
  {status:'PUBLISHED',product:{status:'ACTIVE',store:{status:'ACTIVE',owner:{status:'ACTIVE',deletedAt:null,emailVerifiedAt:{not:null}}}}},
 ]}
 if(!preview)return {model:await db.marketplaceStaticModel.findFirst({where,select:metadata})}
 const row=await db.marketplaceStaticModel.findFirst({where,select:{...metadata,bytes:true,sha256:true}})
 if(!row)return {model:null,packet:null}
 const {bytes,sha256,...model}=row
 if(bytes.length!==model.byteSize||bytes.length>MAX_SAVED_MODEL_BYTES||digest(bytes)!==sha256)throw errors.unavailable('MODEL_UNAVAILABLE','Model preview unavailable. Use the product photos.')
 let packet:unknown
 try{packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
 catch{throw errors.unavailable('MODEL_UNAVAILABLE','Model preview unavailable. Use the product photos.')}
 return {model,packet}
}

/** Owner-only metadata for removal, including retired listings. Never returns
 * model bytes or allows an inactive listing to publish or preview geometry. */
export async function getModelCleanupMetadata(id:string,userId:string){
 const model=await db.marketplaceStaticModel.findFirst({where:{productId:id,product:{store:{ownerId:userId}}},select:metadata})
 return {model}
}
