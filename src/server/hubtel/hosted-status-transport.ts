import {hostedCollectionEvidence} from './hosted-checkout-policy'
/** Merchant-scoped observation only. This function is not a fulfillment
 * authority. Only a server-owned immutable attempt may supply the binding.
 * No initiation, refund, payout or retry of an uncertain collection. */
type MerchantConfig={merchantAccountNumber:string;clientId:string;clientSecret:string;verifiedGhanaMerchant:boolean}
type Binding={reference:string;expectedMinor:number;providerTransactionId?:string|null}
function validate(config:MerchantConfig,binding:Binding){
 if(!config.verifiedGhanaMerchant||!/^\d{1,24}$/.test(config.merchantAccountNumber)||!config.clientId||!config.clientSecret||config.clientId.includes(':')||/[\x00-\x1f\x7f]/.test(config.clientId+config.clientSecret))throw new Error('Approved Hubtel Ghana merchant configuration required.')
 if(!/^[A-Za-z0-9_-]{1,32}$/.test(binding.reference)||!Number.isSafeInteger(binding.expectedMinor)||binding.expectedMinor<1||binding.expectedMinor>100_000_000||(binding.providerTransactionId!=null&&!/^[A-Za-z0-9_-]{1,128}$/.test(binding.providerTransactionId)))throw new Error('Immutable payment attempt binding required.')
}
export async function observeHostedCollection(config:MerchantConfig,binding:Binding,fetcher:typeof fetch=fetch){
 validate(config,binding)
 const url=new URL('https://api-txnstatus.hubtel.com/transactions/'+config.merchantAccountNumber+'/status')
 url.searchParams.set('clientReference',binding.reference)
 try{
  const result=await fetcher(url.toString(),{
   method:'GET',headers:{Accept:'application/json',Authorization:'Basic '+Buffer.from(config.clientId+':'+config.clientSecret).toString('base64')},
   redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
  })
  if(!result.ok)throw new Error('Provider observation unavailable.')
  return hostedCollectionEvidence(await result.json(),{...binding,verifiedGhanaMerchant:config.verifiedGhanaMerchant})
 }catch{throw new Error('Hubtel collection status could not be independently verified. Do not retry payment.') }
}
