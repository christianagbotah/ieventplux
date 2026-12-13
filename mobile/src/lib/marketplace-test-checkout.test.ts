import {expect,test} from 'bun:test'
import {testCheckoutStatus,testCheckoutUrl,testCheckoutVerified} from './marketplace-test-checkout'
const ready={available:true,environment:'test',state:'READY',totalMinor:70000,currency:'GHS',canInitialize:true,canVerify:false,allocation:null,fulfillmentEnabled:false}
test('test checkout cannot imply real sale or settlement',()=>{
 expect(testCheckoutStatus(ready)?.state).toBe('READY')
 for(const change of [{environment:'live'},{fulfillmentEnabled:true},{totalMinor:-1},{canVerify:true},{allocation:'SETTLED'},{state:'COLLECTION_VERIFIED'}])expect(testCheckoutStatus({...ready,...change})).toBeNull()
 expect(testCheckoutStatus({...ready,state:'COLLECTION_VERIFIED',canInitialize:false,allocation:'REVIEW_REQUIRED'})?.state).toBe('COLLECTION_VERIFIED')
 expect(testCheckoutVerified({environment:'test',collection:'SANDBOX_CONFIRMED',allocation:'REVIEW_REQUIRED',fulfillmentEnabled:false})).toBe(true)
 expect(testCheckoutVerified({environment:'live',collection:'SANDBOX_CONFIRMED',allocation:'REVIEW_REQUIRED',fulfillmentEnabled:false})).toBe(false)
})
test('only exact HTTPS Paystack checkout URL can be opened',()=>{
 const value={environment:'test',fulfillmentEnabled:false,checkoutUrl:'https://checkout.paystack.com/fixture'}
 expect(testCheckoutUrl(value)).toBe(value.checkoutUrl)
 for(const checkoutUrl of ['https://checkout.paystack.com.evil.invalid/fixture','http://checkout.paystack.com/fixture','https://user@checkout.paystack.com/fixture','https://checkout.paystack.com:123/fixture','javascript:alert(1)','https://checkout.paystack.com/'])expect(testCheckoutUrl({...value,checkoutUrl})).toBeNull()
 expect(testCheckoutUrl({...value,environment:'live'})).toBeNull()
})
