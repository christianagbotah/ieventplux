import {expect,test} from 'bun:test'
import {observeTestRefund} from './paystack-refund-observation'
const receipt={reference:'TEST-ORDER-1',providerTransactionId:'123',amountMinor:100,chargedMinor:102,feeMinor:2,customerFeeMinor:2,currency:'GHS'}
const refund={id:456,transaction:123,domain:'test',currency:'GHS',amount:102,deducted_amount:102,fully_deducted:true,status:'processed',refunded_at:'2026-12-02T00:00:00Z'}
const fake=(patch:Record<string,unknown>={})=>((url:string,init:RequestInit)=>{
 expect(url).toBe('https://api.paystack.co/refund/456');expect(init.method).toBe('GET');expect(init.redirect).toBe('error');expect(init.body).toBeUndefined()
 return Promise.resolve(Response.json({status:true,data:{...refund,...patch}}))
}) as typeof fetch
test('full and partial refund evidence uses original charged amount, not purchase alone',async()=>{
 expect(await observeTestRefund('456',receipt,'sk_test_synthetic',fake())).toMatchObject({scope:'FULL_CHARGE',providerProcessed:true,customerReceiptVerified:false,splitReversalVerified:false,ledgerMutation:false})
 expect(await observeTestRefund('456',receipt,'sk_test_synthetic',fake({amount:100,deducted_amount:100}))).toMatchObject({scope:'PARTIAL_CHARGE'})
})
test('pending does not imply returned money',async()=>{
 expect(await observeTestRefund('456',receipt,'sk_test_synthetic',fake({status:'pending',fully_deducted:false,deducted_amount:0,refunded_at:null}))).toMatchObject({providerProcessed:false,customerReceiptVerified:false})
})
test('mismatched identity, environment, amount or processed evidence fails closed',async()=>{
 for(const patch of [{id:457},{transaction:124},{domain:'live'},{currency:'NGN'},{amount:103,deducted_amount:103},{amount:0},{deducted_amount:101},{refunded_at:null},{status:'unknown'}])await expect(observeTestRefund('456',receipt,'sk_test_synthetic',fake(patch))).rejects.toThrow()
})
test('live key and invalid ID rejected before transport',async()=>{
 let calls=0;const never=((_url:string,_init:RequestInit)=>{calls++;return Promise.reject(new Error('Unexpected request'))}) as unknown as typeof fetch
 await expect(observeTestRefund('../456',receipt,'sk_test_synthetic',never)).rejects.toThrow()
 await expect(observeTestRefund('456',receipt,'sk_live_synthetic',never)).rejects.toThrow()
 expect(calls).toBe(0)
})
