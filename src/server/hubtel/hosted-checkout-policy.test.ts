import {expect,test} from 'bun:test'
import {hostedInitiationEvidence,hostedCollectionEvidence} from './hosted-checkout-policy'
const binding={reference:'IEVX-TEST-1',expectedMinor:100,verifiedGhanaMerchant:true}
const data={clientReference:binding.reference,transactionId:'txn-test',currencyCode:null,status:'Paid',amount:1.01,charges:0.01,amountAfterCharges:1}
const observe=(patch:Record<string,unknown>={},b=binding)=>hostedCollectionEvidence({responseCode:'0000',data:{...data,...patch}},b)
test('merchant fee-inclusive and merchant-borne evidence remain distinct',()=>{
 expect(observe()).toMatchObject({outcome:'SUCCESS',amountMinor:100,chargedMinor:101,feeMinor:1,netMinor:100,fulfillmentEnabled:false})
 expect(observe({amount:1,amountAfterCharges:0.99})).toMatchObject({chargedMinor:100,netMinor:99})
})
test('reject incomplete fees, fractional pesewas, wrong merchant, currency or identity',()=>{
 for(const p of [{amount:0.99},{charges:null},{charges:0.02},{amount:1.001},{amount:'1e0'},{currencyCode:'USD'},{currency:'USD'},{clientReference:'other'},{ClientReference:'other'},{transactionId:null}])expect(()=>observe(p)).toThrow()
 expect(()=>observe({}, {...binding,verifiedGhanaMerchant:false})).toThrow()
 expect(()=>hostedCollectionEvidence({responseCode:'0000',data},{...binding,providerTransactionId:'other'})).toThrow()
})
test('API success code alone never implies paid collection',()=>{
 expect(observe({status:'Pending'}).outcome).toBe('PENDING')
 expect(observe({status:'Not Paid'}).outcome).toBe('UNKNOWN')
 expect(()=>observe({status:'Failed',transactionId:null})).toThrow()
})
test('checkout session identity is distinct from collected transaction identity',()=>{
 const init={responseCode:'0000',status:'Success',data:{clientReference:binding.reference,checkoutId:'session-test',checkoutUrl:'https://pay.hubtel.com/test'}}
 expect(hostedInitiationEvidence(init,binding.reference)).toMatchObject({checkoutId:'session-test',paymentConfirmed:false})
 for(const patch of [{clientReference:'other'},{checkoutId:null},{checkoutUrl:'https://pay.hubtel.com.evil.invalid/test'},{checkoutUrl:'http://pay.hubtel.com/test'}])expect(()=>hostedInitiationEvidence({...init,data:{...init.data,...patch}},binding.reference)).toThrow()
})
