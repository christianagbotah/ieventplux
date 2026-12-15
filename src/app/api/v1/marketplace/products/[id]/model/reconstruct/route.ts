import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,rateLimit,requireUser} from '@/server/api'
import {checkModelWrite,saveProductModel} from '@/server/services/marketplace-static-models'
import {ModelPolicyError,MAX_SAVED_MODELS_PER_OWNER} from '@/server/marketplace-static-model-policy'
import {createReconstructionProvider,readReconstructionImages,reconstructionApproval,reconstructionAuditId,providerTaskId,type ReconstructionApproval} from '@/server/marketplace-ai-reconstruction'
type Context={params:Promise<{id:string}>}
const noStore={headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}
function policy(e:unknown):never{if(e instanceof ModelPolicyError)throw errors.badRequest(e.message);throw e}
function fence(a:ReconstructionApproval){return {expectedUserId:a.ownerId,expectedProductRevision:new Date(a.productRevision),expectedModelRevision:a.modelRevision}}
function provider(){return createReconstructionProvider(process.env.MARKETPLACE_AI_MESHY_API_KEY!)}
const audit=(a:ReconstructionApproval,kind:'reservation'|'receipt'|'imported',after:string)=>({id:reconstructionAuditId(a.id,kind),actorUserId:a.ownerId,actorLabel:'store-owner',action:'marketplace.product.model.ai.'+kind,entityType:'MarketplaceProduct',entityId:a.productId,after})
async function record(a:ReconstructionApproval,kind:'reservation'|'receipt'|'imported'){
 const row=await db.auditLog.findUnique({where:{id:reconstructionAuditId(a.id,kind)},select:{actorUserId:true,entityId:true,action:true,after:true}})
 if(row&&(row.actorUserId!==a.ownerId||row.entityId!==a.productId||row.action!=='marketplace.product.model.ai.'+kind))throw errors.conflict('Reconstruction approval was already used.')
 if(row&&kind==='reservation'){
  let data:{productRevision?:string;modelRevision?:string;profile?:string}|null=null
  try{data=JSON.parse(row.after??'null')}catch{}
  if(data?.productRevision!==a.productRevision||data?.modelRevision!==a.modelRevision||data?.profile!=='meshy-v2-geometry-pilot')throw errors.conflict('This approval is bound to an earlier product or model revision.')
 }
 return row
}
async function verify(a:ReconstructionApproval){
 await checkModelWrite(a.productId,a.ownerId,fence(a))
 const model=await db.marketplaceStaticModel.findUnique({where:{productId:a.productId},select:{revision:true}})
 if((model?.revision??'none')!==a.modelRevision)throw errors.conflict('Model changed. A new approval is required.')
}
async function task(a:ReconstructionApproval){
 if(!await record(a,'reservation'))return null
 const receipt=await record(a,'receipt')
 if(!receipt)return null
 let v:unknown
 try{v=JSON.parse(receipt.after??'null')?.taskId}catch{}
 return providerTaskId(v)
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),{id}=await ctx.params
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Account changed.')
 await rateLimit(req,'marketplace-model-ai-status-'+user.id,20,60000)
 const a=reconstructionApproval(user.id,id)
 if(!a)return jsonOk({state:'UNAVAILABLE'},noStore)
 try{
  if(await record(a,'imported'))return jsonOk({state:'IMPORTED'},noStore)
  await verify(a)
  if(!await record(a,'reservation'))return jsonOk({state:'READY',expiresAt:a.expiresAt},noStore)
  const taskId=await task(a)
  if(!taskId)return jsonOk({state:'REVIEW_REQUIRED'},noStore)
  const status=await provider().status(taskId)
  return jsonOk({state:status.status,expiresAt:a.expiresAt},noStore)
 }catch(e){return policy(e)}
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),{id}=await ctx.params
 if(req.headers.get('x-expected-user-id')!==user.id)throw errors.conflict('Account changed.')
 await rateLimit(req,'marketplace-model-ai-action-'+user.id,3,60000)
 const a=reconstructionApproval(user.id,id)
 if(!a)throw errors.forbidden('No approved AI reconstruction pilot is available.')
 if(req.headers.get('x-expected-product-revision')!==a.productRevision||req.headers.get('x-expected-model-revision')!==a.modelRevision)throw errors.conflict('Product or model approval changed. Reload.')
 try{
  await verify(a)
  const action=req.nextUrl.searchParams.get('action')
  if(action==='import'){
   if(await record(a,'imported'))throw errors.conflict('Model has already been imported.')
   const taskId=await task(a)
   if(!taskId)throw errors.conflict('Provider task has not been confirmed.')
   const result=await provider().status(taskId)
   if(result.status!=='SUCCEEDED'||!result.modelUrl)throw errors.conflict('Provider model is not ready.')
   const bytes=await provider().model(result.modelUrl)
   const current=reconstructionApproval(user.id,id)
   if(!current||JSON.stringify(current)!==JSON.stringify(a))throw errors.conflict('Approval expired or changed. Draft was not imported.')
   // The same strict renderer-compatible GLB validator and revision fence
   // applies as for manual upload; never auto-publish provider output.
   const model=await saveProductModel(id,user.id,fence(a),bytes,'AI_ASSISTED')
   await db.auditLog.create({data:audit(a,'imported',JSON.stringify({revision:model.revision}))})
   return jsonOk({state:'IMPORTED',model},noStore)
  }
  if(action!=='start'||req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw errors.badRequest('Invalid reconstruction request.')
  if(await record(a,'reservation'))throw errors.conflict('This one-use approval has already been reserved. Check status; never retry automatically.')
  const input=await readReconstructionImages(req.body,req.headers.get('content-length'))
  try{
   await db.$transaction(async tx=>{
    const product=await tx.marketplaceProduct.findUnique({where:{id},select:{updatedAt:true,status:true,deletedAt:true,productKind:true,store:{select:{ownerId:true,status:true,deletedAt:true}}}})
    const model=await tx.marketplaceStaticModel.findUnique({where:{productId:id},select:{revision:true}})
    if(!product||product.updatedAt.toISOString()!==a.productRevision||product.deletedAt||product.status==='ARCHIVED'||product.productKind!=='GOODS'||product.store.ownerId!==user.id||product.store.deletedAt||product.store.status==='SUSPENDED'||(model?.revision??'none')!==a.modelRevision)throw errors.conflict('Product or model changed.')
    if(!model&&await tx.marketplaceStaticModel.count({where:{product:{store:{ownerId:user.id}}}})>=MAX_SAVED_MODELS_PER_OWNER)throw errors.conflict('Saved model slots are full.')
    // Deterministic unique durable reservation BEFORE the potentially billable
    // call. Never release it after a network error or uncertain provider reply.
    await tx.auditLog.create({data:audit(a,'reservation',JSON.stringify({productRevision:a.productRevision,modelRevision:a.modelRevision,consent:true,photoHashes:input.hashes,profile:'meshy-v2-geometry-pilot'}))})
   },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  }catch(e){if(e&&typeof e==='object'&&'code'in e&&['P2002','P2034'].includes(String(e.code)))throw errors.conflict('Generation already reserved or product changed. Check status.');throw e}
  const stillApproved=reconstructionApproval(user.id,id)
  if(!stillApproved||JSON.stringify(stillApproved)!==JSON.stringify(a))throw errors.conflict('Approval changed. Generation was not submitted.')
  const taskId=await provider().start(input.photos)
  await db.auditLog.create({data:audit(a,'receipt',JSON.stringify({taskId}))})
  return jsonOk({state:'PENDING'},noStore)
 }catch(e){return policy(e)}
})}
