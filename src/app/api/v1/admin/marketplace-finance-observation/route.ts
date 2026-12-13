import {NextRequest} from 'next/server'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,requirePlatformRole,requireElevated,readJson,rateLimit} from '@/server/api'
import {marketplaceFinanceScope,marketplaceObservationAction,marketplaceObservationReference,verifiedMarketplaceAmounts} from '@/server/marketplace-finance-observation-policy'
import {sandboxTransportKey} from '@/server/platform-paystack-transport'
import {observeTestSettlementMembership} from '@/server/paystack-settlement-membership'
import {observeTestRefund} from '@/server/paystack-refund-observation'
const headers={'Cache-Control':'private, no-store'}
function scope(){
 const selected=marketplaceFinanceScope(process.env)
 if(!selected)return null
 try{return {...selected,key:sandboxTransportKey(process.env)}}catch{return null}
}
async function evidence(selected:NonNullable<ReturnType<typeof scope>>){
 const row=await db.marketplacePurchaseRequest.findUnique({where:{id:selected.requestId},select:{buyerId:true,storeId:true,totalMinor:true,currency:true,stockHold:{select:{checkoutDraft:{select:{id:true,totalMinor:true,currency:true}}}}}})
 const draft=row?.stockHold?.checkoutDraft
 if(!row||row.buyerId!==selected.buyerId||!draft||row.currency!=='GHS'||draft.currency!==row.currency||draft.totalMinor!==row.totalMinor)return null
 const intent=await db.platformPaymentIntent.findUnique({where:{purpose_sourceId:{purpose:'MARKETPLACE_GOODS',sourceId:'sandbox:'+draft.id}},include:{sandboxAttempt:{include:{checkout:true,collectionEvidence:true}}}})
 if(!intent||intent.reference!==marketplaceObservationReference(draft.id)||intent.status!=='PLANNED'||intent.route!=='PROVIDER_SPLIT'||intent.beneficiaryKind!=='STORE'||intent.beneficiaryId!==row.storeId||intent.totalMinor!==draft.totalMinor||intent.currency!==draft.currency)return null
 const attempt=intent.sandboxAttempt,receipt=attempt?.collectionEvidence
 if(!attempt||!receipt||!attempt.checkout||!['INITIALIZING','REDIRECTED','UNKNOWN'].includes(attempt.checkout.status)||attempt.reference!==intent.reference||attempt.expectedAmountMinor!==intent.totalMinor||attempt.currency!==intent.currency||receipt.currency!==intent.currency||receipt.providerTransactionId!==attempt.providerTransactionId||!receipt.recipientCode||receipt.recipientCode!==attempt.recipientCode||receipt.allocation!=='REVIEW_REQUIRED'||!verifiedMarketplaceAmounts(receipt,intent.totalMinor)||receipt.chargedMinor===null||receipt.feeMinor===null||receipt.customerFeeMinor===null)return null
 return {intent,receipt:{reference:intent.reference,providerTransactionId:receipt.providerTransactionId,amountMinor:receipt.amountMinor,chargedMinor:receipt.chargedMinor,feeMinor:receipt.feeMinor,customerFeeMinor:receipt.customerFeeMinor,recipientCode:receipt.recipientCode,currency:receipt.currency}}
}
export async function GET(req:NextRequest){return handle(async()=>{
 const user=await requirePlatformRole('admin:finance')
 if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Account changed. Refresh finance console.')
 const selected=scope(),found=selected?await evidence(selected):null
 return jsonOk(found?{available:true,reference:found.intent.reference,totalMinor:found.intent.totalMinor,currency:'GHS',environment:'test',allocationVerified:false,settlementVerified:false,fulfillmentEnabled:false}:{available:false},{headers})
})}
export async function POST(req:NextRequest){return handle(async()=>{
 const role=await requirePlatformRole('admin:finance'),user=await requireElevated()
 if(role.id!==user.id||!user.emailVerifiedAt)throw errors.forbidden('Verified finance account required.')
 await rateLimit(req,'marketplace-finance-observation-'+user.id,5,60000)
 let action
 try{action=marketplaceObservationAction(await readJson(req),user.id)}catch{throw errors.badRequest('Confirm the exact test reference and numeric observation ID.')}
 const selected=scope(),found=selected?await evidence(selected):null
 if(!selected||!found||found.intent.reference!==action.reference)throw errors.notFound('Verified marketplace test collection unavailable.')
 try{
  const result=action.action==='OBSERVE_SETTLEMENT'?await observeTestSettlementMembership(action.observationId,found.receipt,selected.key):await observeTestRefund(action.observationId,found.receipt,selected.key)
  const current=scope(),fresh=current?await evidence(current):null
  if(!current||current.requestId!==selected.requestId||current.buyerId!==selected.buyerId||!fresh||fresh.intent.id!==found.intent.id||JSON.stringify(fresh.receipt)!==JSON.stringify(found.receipt))throw Error('Evidence changed.')
  await db.auditLog.create({data:{actorUserId:user.id,actorLabel:'finance-admin',action:action.action==='OBSERVE_SETTLEMENT'?'marketplace.certification.settlement_membership':'marketplace.certification.refund_observation',entityType:'PlatformPaymentIntent',entityId:found.intent.id,after:JSON.stringify({environment:'test',reference:found.intent.reference,...result})}})
  return jsonOk({reference:found.intent.reference,environment:'test',observation:result,fulfillmentEnabled:false},{headers})
 }catch{throw errors.conflict('Test evidence not confirmed. No financial state changed.')}
})}
