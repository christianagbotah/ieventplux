import {assertFreshRecipientReview} from '../sandbox-recipient-review'
import {verifySandboxSubaccount} from '../marketplace-paystack-sandbox'
import {bindSandboxTransaction} from './sandbox-transaction-binding'
import {createHash} from 'node:crypto'
import {db} from '@/lib/db'
import {prepareSandboxAttempt} from './platform-sandbox-attempts'
import {revalidateMarketplaceSandboxInitialization} from './marketplace-payment-plans'
import {sandboxCheckoutDisposition} from '../platform-sandbox-checkout-policy'
import {initializeTestCheckout,verifyTestCollection,sandboxTransportKey} from '../platform-paystack-transport'
async function requireUnchargedCheckout(attemptId:string){
 const current=await db.platformSandboxAttempt.findUniqueOrThrow({
  where:{id:attemptId},
  select:{providerTransactionId:true,checkout:{select:{status:true,checkoutUrl:true}},collectionEvidence:{select:{attemptId:true}}},
 })
 const disposition=sandboxCheckoutDisposition({checkoutStatus:current.checkout?.status??null,hasCollectionEvidence:!!current.collectionEvidence,providerTransactionId:current.providerTransactionId})
 if(!disposition.mayInitialize)throw new Error('Checkout not reusable. Reconcile the existing attempt.')
 return current.checkout?.checkoutUrl??null
}
/** Internal certification entry point only. No HTTP route; no live credentials.
 * Never retry an ambiguous initialization automatically. */
export async function initializePreparedSandboxCheckout(intentId:string,email:string){
 const key=sandboxTransportKey(process.env)
 await revalidateMarketplaceSandboxInitialization(intentId,email)
 const {attemptId,plan,recipientReview}=await prepareSandboxAttempt(intentId,email)
 await requireUnchargedCheckout(attemptId)
 // Verify before claiming or making a new provider initialization request.
 // A failed GET has no uncertain collection side effect.
 if(plan.subaccount){
  if(!recipientReview||recipientReview.code!==plan.subaccount)throw new Error('Verified recipient required.')
  const observed=await verifySandboxSubaccount(recipientReview.code,recipientReview.destination)
  const fresh=await prepareSandboxAttempt(intentId,email)
  if(fresh.attemptId!==attemptId||JSON.stringify(fresh.plan)!==JSON.stringify(plan))throw new Error('Payment plan changed.')
  assertFreshRecipientReview(recipientReview,observed,fresh.recipientReview)
 }
 await revalidateMarketplaceSandboxInitialization(intentId,email)
 const requestHash=createHash('sha256').update(JSON.stringify(plan)).digest('hex')
 try{await db.platformSandboxCheckout.create({data:{attemptId,requestHash,status:'INITIALIZING'}})}
 catch(e){
  if(!e||typeof e!=='object'||!('code' in e)||e.code!=='P2002')throw e
  const existing=await db.platformSandboxCheckout.findUniqueOrThrow({where:{attemptId}})
  if(existing.requestHash!==requestHash||existing.status!=='REDIRECTED'||!existing.checkoutUrl)throw new Error('Checkout already claimed or uncertain; reconciliation required.')
  const checkoutUrl=await requireUnchargedCheckout(attemptId)
  if(checkoutUrl!==existing.checkoutUrl)throw new Error('Stored checkout link not confirmed.')
  return {attemptId,checkoutUrl,environment:'test' as const,fulfillmentEnabled:false as const}
 }
 try{
  const initialized=await initializeTestCheckout(plan,key)
  await db.platformSandboxCheckout.update({where:{attemptId},data:{status:'REDIRECTED',checkoutUrl:initialized.checkoutUrl}})
 }catch{
  await db.platformSandboxCheckout.updateMany({where:{attemptId,status:'INITIALIZING'},data:{status:'UNKNOWN'}})
  throw new Error('Sandbox initialization uncertain; do not retry automatically.')
 }
 const checkoutUrl=await requireUnchargedCheckout(attemptId)
 if(!checkoutUrl)throw new Error('Sandbox checkout URL unavailable.')
 return {attemptId,checkoutUrl,environment:'test' as const,fulfillmentEnabled:false as const}
}
/** Independent provider confirmation. Evidence only; never issues tickets,
 * credits ledgers, enables plans, advertises, or claims settlement. */
export async function reconcilePreparedSandboxCollection(intentId:string,email:string){
 const key=sandboxTransportKey(process.env)
 const {attemptId,plan}=await prepareSandboxAttempt(intentId,email,'RECONCILE')
 const checkout=await db.platformSandboxCheckout.findUnique({where:{attemptId}})
 if(!checkout||checkout.requestHash!==createHash('sha256').update(JSON.stringify(plan)).digest('hex'))throw new Error('Matching initialized request required.')
 const verified=await verifyTestCollection(plan,key)
 return db.$transaction(async tx=>{
  await bindSandboxTransaction(tx,attemptId,verified.providerTransactionId)
  const data={attemptId,providerTransactionId:verified.providerTransactionId,amountMinor:verified.amountMinor,chargedMinor:verified.chargedMinor,feeMinor:verified.feeMinor,customerFeeMinor:verified.customerFeeMinor,currency:verified.currency,recipientCode:plan.subaccount??null,allocation:verified.allocation}
  const existing=await tx.platformSandboxCollectionEvidence.upsert({where:{attemptId},create:data,update:{}})
  if(existing.providerTransactionId!==data.providerTransactionId||existing.amountMinor!==data.amountMinor||existing.currency!==data.currency||existing.recipientCode!==data.recipientCode||existing.allocation!==data.allocation)throw new Error('Conflicting collection evidence.')
  // The attempt transaction lock serializes receipt binding and fee evidence.
  // Only a fresh independent verification may fill an entirely unknown legacy receipt.
  if(existing.chargedMinor===null&&existing.feeMinor===null&&existing.customerFeeMinor===null){
   const filled=await tx.platformSandboxCollectionEvidence.updateMany({where:{attemptId,chargedMinor:null,feeMinor:null,customerFeeMinor:null},data:{chargedMinor:data.chargedMinor,feeMinor:data.feeMinor,customerFeeMinor:data.customerFeeMinor}})
   if(filled.count!==1)throw new Error('Collection fee evidence changed; review required.')
  }else if(existing.chargedMinor!==data.chargedMinor||existing.feeMinor!==data.feeMinor||existing.customerFeeMinor!==data.customerFeeMinor)throw new Error('Collection fee evidence requires review.')
  return {attemptId,collection:verified.collection,allocation:verified.allocation,requestedMinor:verified.requestedMinor,chargedMinor:verified.chargedMinor,feeMinor:verified.feeMinor,customerFeeMinor:verified.customerFeeMinor,netAfterFeeMinor:verified.netAfterFeeMinor,fulfillmentEnabled:false as const}
 })
}
