import {expect,test} from 'bun:test'
import {observeTestSettlementMembership} from './paystack-settlement-membership'
const receipt={reference:'TEST-ORDER-1',providerTransactionId:'123',currency:'GHS',amountMinor:10000,chargedMinor:10000,feeMinor:195,customerFeeMinor:0,recipientCode:'ACCT_test123'}
const row={id:123,reference:receipt.reference,domain:'test',currency:'GHS',status:'success',amount:10000,fees:195,requested_amount:10000,subaccount:{subaccount_code:receipt.recipientCode}}
const key='sk_test_synthetic'
const fake=(fn:(url:string,init:RequestInit)=>Response)=>((url:string,init:RequestInit)=>Promise.resolve(fn(url,init))) as typeof fetch
const page=(data:unknown[],number=1,total=data.length)=>Response.json({status:true,data,meta:{page:number,total,perPage:100,pageCount:Math.ceil(total/100)}})
test('matching batch membership is never proof of allocation or bank settlement',async()=>{
 const out=await observeTestSettlementMembership('456',receipt,key,fake((url,init)=>{
  expect(url).toBe('https://api.paystack.co/settlement/456/transactions?perPage=100&page=1')
  expect(init.method).toBe('GET');expect(init.redirect).toBe('error');expect(init.body).toBeUndefined()
  return page([row])
 }))
 expect(out).toMatchObject({membership:'TEST_TRANSACTION_LISTED',allocationVerified:false,settlementVerified:false,bankReceiptVerified:false,fulfillmentEnabled:false})
})
test('complete empty list does not prove settlement failed',async()=>{
 expect(await observeTestSettlementMembership('456',receipt,key,fake(()=>page([])))).toMatchObject({membership:'TEST_TRANSACTION_NOT_LISTED',settlementVerified:false})
})
test('wrong transaction, environment, recipient or money never counts',async()=>{
 for(const patch of [{reference:'other'},{id:124},{domain:'live'},{currency:'NGN'},{status:'failed'},{amount:9999},{fees:196},{subaccount:{subaccount_code:'ACCT_other'}}])await expect(observeTestSettlementMembership('456',receipt,key,fake(()=>page([{...row,...patch}])))).rejects.toThrow()
})
test('reject duplicates, missing pages, invalid key, path and unsafe identity',async()=>{
 await expect(observeTestSettlementMembership('456',receipt,key,fake(()=>page([row,row])))).rejects.toThrow()
 await expect(observeTestSettlementMembership('456',receipt,key,fake(()=>page([row],1,501)))).rejects.toThrow()
 await expect(observeTestSettlementMembership('456',receipt,key,fake(()=>page([row],1,2)))).rejects.toThrow()
 await expect(observeTestSettlementMembership('456',receipt,key,fake(()=>new Response('',{status:403})))).rejects.toThrow()
 let calls=0;const never=fake(()=>{calls++;throw new Error('Unexpected request')})
 await expect(observeTestSettlementMembership('../456',receipt,key,never)).rejects.toThrow()
 await expect(observeTestSettlementMembership('456',receipt,'sk_live_synthetic',never)).rejects.toThrow()
 await expect(observeTestSettlementMembership('456',{...receipt,providerTransactionId:'9007199254740993'},key,never)).rejects.toThrow()
 expect(calls).toBe(0)
})
test('complete multi-page scan checks later pages before returning a match',async()=>{
 const unrelated=Array.from({length:100},(_,i)=>({...row,id:1000+i,reference:'TEST-OTHER-'+i}))
 let calls=0
 const result=await observeTestSettlementMembership('456',receipt,key,fake((url)=>{calls++;return url.endsWith('page=1')?page(unrelated,1,101):page([row],2,101)}))
 expect(calls).toBe(2);expect(result.membership).toBe('TEST_TRANSACTION_LISTED')
})
test('direct batch membership rejects unexpected transaction group split evidence',async()=>{
 const direct={...receipt,recipientCode:null}
 const directRow={...row,subaccount:{}}
 expect(await observeTestSettlementMembership('456',direct,key,fake(()=>page([{...directRow,split:{}}])))).toMatchObject({membership:'TEST_TRANSACTION_LISTED',settlementVerified:false})
 for(const split of [{split_code:'SPL_synthetic'},'SPL_synthetic',[]])await expect(observeTestSettlementMembership('456',direct,key,fake(()=>page([{...directRow,split}])))).rejects.toThrow()
 await expect(observeTestSettlementMembership('456',direct,key,fake(()=>page([{...directRow,split:{},split_code:'SPL_synthetic'}])))).rejects.toThrow()
})
