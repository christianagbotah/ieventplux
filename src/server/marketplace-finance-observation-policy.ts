import {createHash} from 'node:crypto'
import {validSettlementId} from './paystack-settlement-membership'
import {validatePaystackAmounts} from './paystack-amount-evidence'
export function marketplaceFinanceScope(env:Record<string,string|undefined>){
 const requestId=env.IEVENTPLUX_MARKETPLACE_CERTIFICATION_REQUEST_ID
 const buyerId=env.IEVENTPLUX_MARKETPLACE_CERTIFICATION_BUYER_ID
 return env.IEVENTPLUX_MARKETPLACE_FINANCE_OBSERVATION_ENABLED==='yes'&&requestId&&buyerId&&/^[A-Za-z0-9_-]{1,100}$/.test(requestId)&&/^[A-Za-z0-9_-]{1,100}$/.test(buyerId)?{requestId,buyerId}:null
}
export function marketplaceObservationAction(raw:unknown,owner:string){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid test observation.')
 const x=raw as Record<string,unknown>
 if(Object.keys(x).some(k=>!['action','expectedUserId','confirmTestOnly','observationId','expectedReference'].includes(k))||x.expectedUserId!==owner||x.confirmTestOnly!==true||!validSettlementId(x.observationId)||typeof x.expectedReference!=='string'||!/^TEST-MARKET-[a-f0-9]{64}$/.test(x.expectedReference)||(x.action!=='OBSERVE_SETTLEMENT'&&x.action!=='OBSERVE_REFUND'))throw Error('Invalid test observation.')
 return {action:x.action,observationId:x.observationId,reference:x.expectedReference}
}
export function marketplaceObservationReference(draftId:string){return 'TEST-MARKET-'+createHash('sha256').update(draftId).digest('hex')}
export function verifiedMarketplaceAmounts(receipt:{amountMinor:number;chargedMinor:number|null;feeMinor:number|null;customerFeeMinor:number|null},totalMinor:number){
 if(receipt.amountMinor!==totalMinor||receipt.chargedMinor===null||receipt.feeMinor===null||receipt.customerFeeMinor===null)return false
 try{return validatePaystackAmounts({amount:receipt.chargedMinor,fees:receipt.feeMinor,requested_amount:receipt.amountMinor},totalMinor).customerFeeMinor===receipt.customerFeeMinor}catch{return false}
}
