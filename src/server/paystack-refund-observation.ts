import {validSettlementId} from './paystack-settlement-membership'
import {validatePaystackAmounts} from './paystack-amount-evidence'
type Receipt={reference:string;providerTransactionId:string;amountMinor:number;chargedMinor:number;feeMinor:number;customerFeeMinor:number;currency:string}
/** Read an existing refund only. No refund submission or ledger change. */
export async function observeTestRefund(refundId:string,receipt:Receipt,key:string,fetcher:typeof fetch=fetch){
 if(!validSettlementId(refundId)||!validSettlementId(receipt.providerTransactionId)||!/^TEST-[A-Za-z0-9.=-]{1,95}$/.test(receipt.reference)||receipt.currency!=='GHS'||!/^sk_test_[A-Za-z0-9]+$/.test(key))throw new Error('Verified test receipt required.')
 const original=validatePaystackAmounts({amount:receipt.chargedMinor,fees:receipt.feeMinor,requested_amount:receipt.amountMinor},receipt.amountMinor)
 if(original.customerFeeMinor!==receipt.customerFeeMinor)throw new Error('Receipt fee evidence mismatch.')
 const response=await fetcher('https://api.paystack.co/refund/'+refundId,{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
 if(!response.ok)throw new Error('Refund observation unavailable.')
 const raw=await response.json()
 const d=raw?.data
 if(raw?.status!==true||!d||Array.isArray(d)||d.domain!=='test'||d.currency!==receipt.currency||!Number.isSafeInteger(d.id)||String(d.id)!==refundId||!Number.isSafeInteger(d.transaction)||String(d.transaction)!==receipt.providerTransactionId||!Number.isSafeInteger(d.amount)||d.amount<1||d.amount>receipt.chargedMinor||!Number.isSafeInteger(d.deducted_amount)||d.deducted_amount<0||d.deducted_amount>d.amount||typeof d.fully_deducted!=='boolean'||d.fully_deducted!==(d.deducted_amount===d.amount))throw new Error('Refund does not match verified test collection.')
 const status=d.status
 if(!['pending','processing','needs-attention','failed','processed'].includes(status))throw new Error('Unknown refund status.')
 if(status==='processed'&&(!d.fully_deducted||typeof d.refunded_at!=='string'||!Number.isFinite(Date.parse(d.refunded_at))))throw new Error('Incomplete processed refund evidence.')
 return {refundId,providerTransactionId:receipt.providerTransactionId,status,amountMinor:d.amount as number,deductedMinor:d.deducted_amount as number,scope:d.amount===receipt.chargedMinor?'FULL_CHARGE':'PARTIAL_CHARGE',providerProcessed:status==='processed',customerReceiptVerified:false as const,splitReversalVerified:false as const,ledgerMutation:false as const}
}
