import {verifiedContactSelect} from '@/server/identity-contact'
import {NextRequest} from 'next/server'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {handle,jsonOk,requirePlatformRole,requireElevated,readJson,rateLimit,errors} from '@/server/api'
import {featureDecision} from '@/server/featured-service-policy'
type Context={params:Promise<{id:string}>}
export async function PATCH(req:NextRequest,ctx:Context){
 return handle(async()=>{
  await requirePlatformRole('admin:settings')
  const actor=await requireElevated()
  await rateLimit(req,'provider-feature-review',15,60000)
  const {id}=await ctx.params,raw=await readJson(req)
  try{return await db.$transaction(async tx=>{
   const p=await tx.serviceProviderProfile.findUnique({where:{id},include:{owner:{select:{status:true,...verifiedContactSelect,deletedAt:true}}}})
   if(!p)throw errors.notFound('Provider not found.')
   if(p.ownerId===actor.id)throw errors.forbidden('Independent reviewer required.')
   const reviewer=await tx.user.findFirst({where:{id:actor.id,status:'ACTIVE',role:'SUPER_ADMIN',deletedAt:null},select:{id:true}})
   if(!reviewer)throw errors.forbidden('Active administrator required.')
   let decision
   try{decision=featureDecision(p,raw,new Date())}catch(e){throw errors.badRequest(e instanceof Error?e.message:'Feature unavailable.')}
   const item=await tx.serviceProviderProfile.update({where:{id},data:{featuredUntil:decision.featuredUntil},select:{id:true,featuredUntil:true}})
   await tx.auditLog.create({data:{actorUserId:actor.id,actorLabel:'service-feature-reviewer',action:'service-provider.feature',entityType:'ServiceProviderProfile',entityId:id,before:JSON.stringify({featuredUntil:p.featuredUntil}),after:JSON.stringify({...item,reason:decision.reason})}})
   return jsonOk({item,billingEnabled:false},{headers:{'Cache-Control':'private, no-store'}})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code==='P2034')throw errors.conflict('Provider changed; refresh and retry.');throw e}
 })
}
