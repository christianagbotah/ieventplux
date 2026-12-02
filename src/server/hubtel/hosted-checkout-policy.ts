/** Hosted collection evidence, adapted from Variety Groceries.
 * No network calls or fulfillment authority. Merchant-specific enablement is separate. */
function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid Hubtel response.')
 return value as Record<string,unknown>
}
function sameField(d:Record<string,unknown>,...keys:string[]){
 const v=keys.map(k=>d[k]).filter(x=>x!==undefined)
 if(v.some(x=>x!==v[0]))throw new Error('Contradictory Hubtel response.')
 return v[0]
}
function id(value:unknown):value is string{return typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)}
function pesewas(value:unknown):number{
 const raw=typeof value==='number'?String(value):value
 if(typeof raw!=='string'||!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw))throw new Error('Invalid Hubtel monetary evidence.')
 const [whole,fraction='']=raw.split('.'),amount=Number(whole)*100+Number(fraction.padEnd(2,'0'))
 if(!Number.isSafeInteger(amount)||amount>100_000_000)throw new Error('Hubtel amount outside certification limit.')
 return amount
}
function result(raw:unknown){
 const r=record(raw)
 if(sameField(r,'responseCode','ResponseCode')!=='0000')throw new Error('Hubtel response not confirmed.')
 if(r.data!==undefined&&r.Data!==undefined)throw new Error('Ambiguous Hubtel data.')
 return {root:r,data:record(r.data??r.Data)}
}
export function hostedInitiationEvidence(raw:unknown,expectedReference:string){
 const {root,data}=result(raw)
 const reference=sameField(data,'clientReference','ClientReference'),checkoutId=sameField(data,'checkoutId','CheckoutId'),url=sameField(data,'checkoutUrl','CheckoutUrl')
 if(!id(expectedReference)||reference!==expectedReference||!id(checkoutId)||sameField(root,'status','Status')!=='Success'||typeof url!=='string'||/[\\\x00-\x20\x7f]/.test(url))throw new Error('Checkout initiation not confirmed.')
 const u=new URL(url)
 if(u.protocol!=='https:'||u.hostname!=='pay.hubtel.com'||u.username||u.password||u.port||u.hash)throw new Error('Untrusted hosted checkout URL.')
 return {reference:expectedReference,checkoutId,checkoutUrl:u.toString(),paymentConfirmed:false as const}
}
export function hostedCollectionEvidence(raw:unknown,binding:{reference:string;expectedMinor:number;providerTransactionId?:string|null;verifiedGhanaMerchant:boolean}){
 if(!id(binding.reference)||!binding.verifiedGhanaMerchant||!Number.isSafeInteger(binding.expectedMinor)||binding.expectedMinor<1||binding.expectedMinor>100_000_000)throw new Error('Verified Ghana merchant and immutable amount required.')
 const {data}=result(raw)
 if(sameField(data,'clientReference','ClientReference','client_reference')!==binding.reference)throw new Error('Merchant reference mismatch.')
 for(const key of ['currencyCode','CurrencyCode','currency','Currency'])if(data[key]!=null&&(typeof data[key]!=='string'||String(data[key]).trim().toUpperCase()!=='GHS'))throw new Error('Collection currency mismatch.')
 const transactionId=sameField(data,'transactionId','TransactionId')
 if(!id(transactionId)||(binding.providerTransactionId!=null&&transactionId!==binding.providerTransactionId))throw new Error('Transaction identity mismatch.')
 const gross=pesewas(sameField(data,'amount','Amount'))
 const charges=sameField(data,'charges','Charges'),net=sameField(data,'amountAfterCharges','AmountAfterCharges')
 const fee=charges==null?null:pesewas(charges),netMinor=net==null?null:pesewas(net)
 if((fee===null)!==(netMinor===null)||fee!==null&&netMinor!==null&&gross!==netMinor+fee)throw new Error('Incomplete or contradictory fee evidence.')
 const matched=gross===binding.expectedMinor||(netMinor===binding.expectedMinor&&fee!==null&&fee>0&&gross===netMinor+fee)
 if(!matched)throw new Error('Immutable purchase amount mismatch.')
 const rawState=sameField(data,'status','Status')
 if(typeof rawState!=='string')throw new Error('Missing collection state.')
 const status=rawState.trim().toUpperCase()
 const outcome=status==='PAID'?'SUCCESS':status==='PENDING'||status==='PROCESSING'?'PENDING':status==='FAILED'||status==='EXPIRED'?'FAILURE':'UNKNOWN'
 return {reference:binding.reference,providerTransactionId:transactionId,outcome,amountMinor:binding.expectedMinor,chargedMinor:gross,feeMinor:fee,netMinor,currency:'GHS' as const,fulfillmentEnabled:false as const}
}
