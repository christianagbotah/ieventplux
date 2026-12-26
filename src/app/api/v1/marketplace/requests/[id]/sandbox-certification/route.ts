import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,requireUser,readJson,rateLimit} from '@/server/api'
import {marketplaceTestCheckoutScope,marketplaceTestCheckoutReady} from '@/server/marketplace-test-checkout-policy'
import {recordMarketplaceSandboxIntent} from '@/server/services/marketplace-payment-plans'
import {sandboxCheckoutDisposition} from '@/server/platform-sandbox-checkout-policy'
import {initializePreparedSandboxCheckout,reconcilePreparedSandboxCollection} from '@/server/services/platform-sandbox-connectivity'

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}
type Context={params:Promise<{id:string}>}
async function scopedRequest(id:string,buyerId:string){
 const scope=marketplaceTestCheckoutScope(process.env,buyerId,id)
 if(!scope)return null
 const row=await db.marketplacePurchaseRequest.findUnique({where:{id},select:{buyerId:true,status:true,totalMinor:true,currency:true,storeId:true,stockHold:{select:{status:true,expiresAt:true,checkoutDraft:{select:{id:true,status:true,totalMinor:true,currency:true,closedAt:true}}}}}})
 const hold=row?.stockHold,draft=hold?.checkoutDraft
 if(!row||row.buyerId!==buyerId||!hold||!draft||draft.totalMinor!==row.totalMinor||draft.currency!==row.currency||row.currency!=='GHS'||row.totalMinor<1||row.totalMinor>scope.maxMinor)return null
 const intent=await db.platformPaymentIntent.findUnique({where:{purpose_sourceId:{purpose:'MARKETPLACE_GOODS',sourceId:'sandbox:'+draft.id}},include:{sandboxAttempt:{include:{checkout:true,collectionEvidence:true}}}})
 if(intent&&(intent.status!=='PLANNED'||intent.currency!==row.currency||intent.totalMinor!==row.totalMinor||intent.beneficiaryKind!=='STORE'||intent.beneficiaryId!==row.storeId||intent.route!=='PROVIDER_SPLIT'||!/^TEST-MARKET-[a-f0-9]{64}$/.test(intent.reference)))throw errors.conflict('Test checkout identity requires reconciliation.')
 const attempt=intent?.sandboxAttempt,checkout=attempt?.checkout,evidence=attempt?.collectionEvidence
 const ready=marketplaceTestCheckoutReady({status:row.status,holdStatus:hold.status,expiresAt:hold.expiresAt,draftStatus:draft.status,closedAt:draft.closedAt,totalMinor:row.totalMinor,currency:row.currency},scope.maxMinor)
 const {mayInitialize,mayVerify}=sandboxCheckoutDisposition({checkoutStatus:checkout?.status??null,hasCollectionEvidence:!!evidence,providerTransactionId:attempt?.providerTransactionId??null})
 const state=evidence?'COLLECTION_VERIFIED':checkout?.status==='REDIRECTED'&&mayInitialize?'TEST_CHECKOUT_READY':checkout||!mayInitialize?'RECONCILIATION_REQUIRED':ready?'READY':'HOLD_UNAVAILABLE'
 return {draft,intent,view:{available:true as const,environment:'test' as const,state,totalMinor:row.totalMinor,currency:'GHS' as const,canInitialize:ready&&mayInitialize,canVerify:!!intent&&mayVerify,allocation:evidence?'REVIEW_REQUIRED' as const:null,fulfillmentEnabled:false as const}}
}
export async function GET(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser()
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Your account changed. Refresh the request.')
 await rateLimit(req,'marketplace-test-checkout-status',40,60000)
 const result=user.emailVerifiedAt?await scopedRequest((await ctx.params).id,user.id):null
 return jsonOk(result?.view??{available:false},{headers})
})}
export async function POST(req:NextRequest,ctx:Context){return handle(async()=>{
 const user=await requireUser(),body=await readJson<Record<string,unknown>>(req),id=(await ctx.params).id
 if(body?.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the request.')
 if(body.action!=='INITIALIZE'&&body.action!=='VERIFY')throw errors.badRequest('Select a test checkout action.')
 await rateLimit(req,'marketplace-test-checkout-'+user.id,6,60000)
 const scoped=user.emailVerifiedAt&&user.email?await scopedRequest(id,user.id):null
 if(!scoped||!user.email)throw errors.notFound('Private test checkout unavailable.')
 try{
  if(body.action==='INITIALIZE'){
   if(!scoped.view.canInitialize||body.acknowledgeTest!==true||body.expectedTotalMinor!==scoped.view.totalMinor)throw errors.conflict('Review the exact test amount and current reservation.')
   const intent=await recordMarketplaceSandboxIntent(scoped.draft.id,user.id)
   const result=await initializePreparedSandboxCheckout(intent.intentId,user.email)
   return jsonOk({environment:'test',checkoutUrl:result.checkoutUrl,fulfillmentEnabled:false},{headers})
  }
  if(!scoped.view.canVerify||!scoped.intent)throw errors.conflict('An initialized test checkout requires verification.')
  const result=await reconcilePreparedSandboxCollection(scoped.intent.id,user.email)
  return jsonOk({environment:'test',collection:result.collection,allocation:result.allocation,fulfillmentEnabled:false},{headers})
 }catch(e){if(e&&typeof e==='object'&&'status'in e)throw e;throw errors.unavailable('TEST_CHECKOUT_UNAVAILABLE','Test checkout could not be confirmed. Refresh status; do not repeat an uncertain initialization.')}
})}
