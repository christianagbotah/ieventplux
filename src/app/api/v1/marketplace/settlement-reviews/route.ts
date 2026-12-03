import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {handle,jsonOk,requirePlatformRole,requireElevated,errors,readJson,rateLimit} from '@/server/api'
import {parseSandboxReview,verifySandboxSubaccount,SandboxVerificationError} from '@/server/marketplace-paystack-sandbox'
export async function GET(){
 return handle(async()=>{
  await requirePlatformRole('admin:finance')
  const items=await db.marketplaceSettlementOnboarding.findMany({orderBy:{updatedAt:'desc'},take:100,select:{state:true,maskedAccount:true,bankName:true,createdAt:true,reviewedAt:true,store:{select:{slug:true,name:true,status:true}}}})
  return jsonOk({items,checkoutEnabled:false},{headers:{'Cache-Control':'private, no-store'}})
 })
}
export async function POST(req:NextRequest){
 return handle(async()=>{
  await requirePlatformRole('admin:finance')
  const user=await requireElevated()
  await rateLimit(req,'marketplace-settlement-review',10,60000)
  let input
  try{input=parseSandboxReview(await readJson(req))}catch(e){if(e instanceof SandboxVerificationError)throw errors.badRequest(e.message);throw e}
  const store=await db.marketplaceStore.findUnique({where:{slug:input.storeSlug,deletedAt:null},select:{id:true,ownerId:true,status:true}})
  if(!store||store.status==='SUSPENDED')throw errors.badRequest('Eligible store required.')
  if(store.ownerId===user.id)throw errors.forbidden('Finance reviewers cannot review their own stores.')
  const existing=await db.marketplaceSettlementOnboarding.findUnique({where:{storeId:store.id}})
  if(!existing||!['REQUESTED','MOMO_REVIEW_REQUIRED','SANDBOX_VERIFIED'].includes(existing.state)||existing.requestedBy!==store.ownerId)throw errors.conflict('Owner request required.')
  const repeat=existing.state==='SANDBOX_VERIFIED'
  if(repeat&&existing.testSubaccountCode!==input.subaccountCode)throw errors.conflict('Re-review must use the existing claimed test subaccount.')
  const currentPrefs=await db.marketplacePaymentPreference.findUnique({where:{storeId:store.id}})
  if(!currentPrefs||!['BANK','MOMO'].includes(currentPrefs.destination)||(!currentPrefs.mobileMoney&&!currentPrefs.card))throw errors.conflict('Eligible settlement preference required.')
  const destination=repeat?(currentPrefs.destination==='MOMO'?'MOMO':'BANK'):existing.state==='MOMO_REVIEW_REQUIRED'?'MOMO':'BANK'
  let verified
  try{verified=await verifySandboxSubaccount(input.subaccountCode,destination)}catch(e){if(e instanceof SandboxVerificationError)throw errors.badRequest(e.message);throw e}
  try{await db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "MarketplaceStore" WHERE id=${store.id} FOR UPDATE`
   const prefs=await tx.marketplacePaymentPreference.findUnique({where:{storeId:store.id}})
   if(!prefs||prefs.destination!==destination||(!prefs.mobileMoney&&!prefs.card))throw errors.conflict('Settlement preferences changed.')
   const fresh=await tx.marketplaceStore.findUnique({where:{id:store.id,deletedAt:null},select:{status:true,ownerId:true}})
   if(!fresh||fresh.ownerId!==store.ownerId||fresh.status==='SUSPENDED')throw errors.conflict('Store eligibility changed.')
   if(repeat){
    const claim=await tx.sandboxSettlementClaim.findUnique({where:{code:input.subaccountCode}})
    if(!claim||claim.beneficiaryKind!=='STORE'||claim.beneficiaryId!==store.id)throw errors.conflict('Existing claim does not match this store.')
   }else await tx.sandboxSettlementClaim.create({data:{code:input.subaccountCode,beneficiaryKind:'STORE',beneficiaryId:store.id}})
   const updated=await tx.marketplaceSettlementOnboarding.updateMany({where:{storeId:store.id,state:existing.state,requestedBy:store.ownerId,updatedAt:existing.updatedAt,testSubaccountCode:existing.testSubaccountCode},data:{state:'SANDBOX_VERIFIED',testSubaccountCode:input.subaccountCode,...verified,reviewedBy:user.id,reviewedAt:new Date()}})
   if(updated.count!==1)throw errors.conflict('Request changed. Reload.')
   await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:'finance-admin',action:'marketplace.settlement.sandbox_verified',entityType:'MarketplaceStore',entityId:store.id,after:JSON.stringify({state:'SANDBOX_VERIFIED',destination})}})
  })}catch(e){if(e&&typeof e==='object'&&'code' in e&&e.code==='P2002')throw errors.conflict('Sandbox account or beneficiary already linked.');throw e}
  return jsonOk({settlementStatus:'SANDBOX_VERIFIED',checkoutEnabled:false})
 })
}
