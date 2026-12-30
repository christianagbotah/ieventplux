import {validatePaystackAmounts} from './paystack-amount-evidence'
import {assertNoDirectSplitEvidence} from './paystack-direct-routing-evidence'
/** Only observes membership in a provider-reported TEST settlement batch.
 * Membership does not prove allocation amounts, settlement status, destination
 * ownership, or bank receipt. Never posts a journal, payout or fulfillment. */
export const validSettlementId=(x:unknown):x is string=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x))
type Receipt={reference:string;providerTransactionId:string;amountMinor:number;chargedMinor:number;feeMinor:number;customerFeeMinor:number;recipientCode:string|null;currency:string}
type ObjectRecord=Record<string,unknown>
function obj(x:unknown):ObjectRecord{
 if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('Invalid settlement evidence.')
 return x as ObjectRecord
}
const integer=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0
export async function observeTestSettlementMembership(settlementId:string,receipt:Receipt,key:string,fetcher:typeof fetch=fetch){
 if(!validSettlementId(settlementId)||!validSettlementId(receipt.providerTransactionId)||!/^TEST-[A-Za-z0-9.=-]{1,95}$/.test(receipt.reference)||receipt.currency!=='GHS'||!/^sk_test_[A-Za-z0-9]+$/.test(key)||receipt.recipientCode!==null&&!/^ACCT_[A-Za-z0-9]{5,80}$/.test(receipt.recipientCode))throw new Error('Verified test receipt required.')
 const baseline=validatePaystackAmounts({amount:receipt.chargedMinor,fees:receipt.feeMinor,requested_amount:receipt.amountMinor},receipt.amountMinor)
 if(baseline.customerFeeMinor!==receipt.customerFeeMinor)throw new Error('Receipt fee evidence mismatch.')
 let total:number|undefined,pageCount:number|undefined,matched=false,seen=0
 const identities=new Set<number>(),references=new Set<string>()
 // Bounded to avoid expensive untrusted pagination. A truncated batch cannot
 // establish absence or a unique transaction match.
 for(let page=1;page<=5;page++){
  const url='https://api.paystack.co/settlement/'+settlementId+'/transactions?perPage=100&page='+page
  const r=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
  if(!r.ok)throw new Error('Provider settlement query not confirmed.')
  const root=obj(await r.json()),meta=obj(root.meta),data=root.data
  if(root.status!==true||!Array.isArray(data)||!integer(meta.total)||!integer(meta.pageCount)||meta.page!==page||!integer(meta.perPage)||meta.perPage!==100||meta.pageCount!==Math.ceil(meta.total/100)||meta.pageCount>5||data.length!==Math.min(100,Math.max(0,meta.total-(page-1)*100))||(total!==undefined&&total!==meta.total)||(pageCount!==undefined&&pageCount!==meta.pageCount))throw new Error('Incomplete or changed settlement pagination.')
  total=meta.total;pageCount=meta.pageCount
  for(const raw of data){
   const row=obj(raw)
   if(!integer(row.id)||row.id===0||typeof row.reference!=='string'||!row.reference||row.domain!=='test'||row.currency!=='GHS'||identities.has(row.id)||references.has(row.reference))throw new Error('Ambiguous settlement transaction identity.')
   identities.add(row.id);references.add(row.reference);seen++
   if(String(row.id)!==receipt.providerTransactionId&&row.reference!==receipt.reference)continue
   if(String(row.id)!==receipt.providerTransactionId||row.reference!==receipt.reference||row.status!=='success'||matched)throw new Error('Settlement transaction mismatch.')
   const amounts=validatePaystackAmounts(row,receipt.amountMinor)
   if(amounts.chargedMinor!==receipt.chargedMinor||amounts.feeMinor!==receipt.feeMinor||amounts.customerFeeMinor!==receipt.customerFeeMinor)throw new Error('Settlement amount evidence mismatch.')
   if(receipt.recipientCode!==null){if(obj(row.subaccount).subaccount_code!==receipt.recipientCode)throw new Error('Settlement transaction recipient mismatch.')}
   else{
    if(row.subaccount!=null&&Object.keys(obj(row.subaccount)).length)throw new Error('Unexpected settlement recipient.')
    assertNoDirectSplitEvidence(row)
   }
   matched=true
  }
  if(page>=Math.max(1,pageCount)){
   if(seen!==total)throw new Error('Incomplete settlement evidence.')
   return {settlementId,membership:matched?'TEST_TRANSACTION_LISTED' as const:'TEST_TRANSACTION_NOT_LISTED' as const,allocationVerified:false as const,settlementVerified:false as const,bankReceiptVerified:false as const,fulfillmentEnabled:false as const}
  }
 }
 throw new Error('Settlement evidence exceeds bounded review.')
}
