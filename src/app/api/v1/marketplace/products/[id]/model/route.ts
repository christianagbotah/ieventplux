import {NextRequest} from 'next/server'
import {handle,jsonOk,requireUser,rateLimit,errors} from '@/server/api'
import {getSession} from '@/server/auth'
import {ModelPolicyError,parseModelRevision,parseProductRevision,readBoundedPublication,readBoundedModelBody,parseModelOrigin} from '@/server/marketplace-static-model-policy'
import {checkModelWrite,getModelCleanupMetadata,getProductModel,saveProductModel,setProductModelPublication,removeProductModel} from '@/server/services/marketplace-static-models'
type Context={params:Promise<{id:string}>}
const noStore={headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}
function fence(req:NextRequest,allowNone=false){
 return {expectedUserId:req.headers.get('x-expected-user-id')??'',expectedProductRevision:parseProductRevision(req.headers.get('x-expected-product-revision')),expectedModelRevision:parseModelRevision(req.headers.get('x-expected-model-revision'),allowNone)}
}
function policyError(e:unknown):never{
 if(e instanceof ModelPolicyError)throw errors.badRequest(e.message)
 throw e
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const {id}=await ctx.params
 const session=await getSession()
 const preview=req.nextUrl.searchParams.get('preview')==='1'
 const publicView=req.nextUrl.searchParams.get('view')==='public'
 await rateLimit(req,preview?'marketplace-model-preview':'marketplace-model-metadata',preview?30:120,60000)
 if(req.nextUrl.searchParams.get('view')==='cleanup'){
  if(!session)throw errors.unauthorized('Sign in to manage saved models.')
  if(req.nextUrl.searchParams.get('expectedUserId')!==session.user.id)throw errors.conflict('Account changed. Reload product.')
  if(preview)throw errors.badRequest('Cleanup view does not provide geometry.')
  return jsonOk(await getModelCleanupMetadata(id,session.user.id),noStore)
 }
 return jsonOk(await getProductModel(id,publicView?null:session?.user.id??null,preview),noStore)
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const {id}=await ctx.params,user=await requireUser()
 await rateLimit(req,'marketplace-model-save-'+user.id,8,60000)
 try{
  const expected=fence(req,true)
  await checkModelWrite(id,user.id,expected)
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='model/gltf-binary')throw errors.badRequest('A binary GLB file is required.')
  const bytes=await readBoundedModelBody(req.body,req.headers.get('content-length'))
  return jsonOk({model:await saveProductModel(id,user.id,expected,bytes,parseModelOrigin(req.headers.get('x-model-origin')))},noStore)
 }catch(e){return policyError(e)}
})}
export async function PATCH(req:NextRequest,ctx:Context){return handle(async()=>{
 const {id}=await ctx.params,user=await requireUser()
 await rateLimit(req,'marketplace-model-publication-'+user.id,20,60000)
 try{
  // Custom identity header is required for authenticated browser mutations.
  if(req.headers.get('x-expected-user-id')!==user.id)throw errors.conflict('Account changed. Reload product.')
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')throw errors.badRequest('JSON publication details required.')
  const data=await readBoundedPublication(req.body,req.headers.get('content-length'))
  return jsonOk({model:await setProductModelPublication(id,user.id,data,data.published,data.reviewedApproximation)},noStore)
 }catch(e){return policyError(e)}
})}
export async function DELETE(req:NextRequest,ctx:Context){return handle(async()=>{
 const {id}=await ctx.params,user=await requireUser()
 await rateLimit(req,'marketplace-model-remove-'+user.id,10,60000)
 try{return jsonOk({model:await removeProductModel(id,user.id,fence(req))},noStore)}
 catch(e){return policyError(e)}
})}
