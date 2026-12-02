import {expect,test} from 'bun:test'
import {observeHostedCollection} from './hosted-status-transport'
const config={merchantAccountNumber:'12345',clientId:'synthetic-id',clientSecret:'synthetic-test',verifiedGhanaMerchant:true}
const binding={reference:'IEVX-TEST-1',expectedMinor:100}
const receipt={responseCode:'0000',data:{clientReference:binding.reference,transactionId:'txn-test',status:'Paid',currencyCode:null,amount:1.01,charges:0.01,amountAfterCharges:1}}
const fake=(fn:(url:string,init:RequestInit)=>Response)=>((url:string,init:RequestInit)=>Promise.resolve(fn(url,init))) as typeof fetch
test('uses exact merchant GET endpoint and immutable receipt amount, not a checkout ID',async()=>{
 const result=await observeHostedCollection(config,binding,fake((url,init)=>{
  expect(url).toBe('https://api-txnstatus.hubtel.com/transactions/12345/status?clientReference=IEVX-TEST-1')
  expect(init.method).toBe('GET');expect(init.redirect).toBe('error');expect(init.body).toBeUndefined()
  return Response.json(receipt)
 }))
 expect(result).toMatchObject({outcome:'SUCCESS',amountMinor:100,chargedMinor:101,providerTransactionId:'txn-test',fulfillmentEnabled:false})
})
test('refuses missing merchant authorization and malformed reference before transport',async()=>{
 let calls=0;const never=fake(()=>{calls++;throw new Error('Unexpected network')})
 for(const patch of [{verifiedGhanaMerchant:false},{merchantAccountNumber:'../123'},{clientId:'x:y'},{clientSecret:''}])await expect(observeHostedCollection({...config,...patch},binding,never)).rejects.toThrow()
 for(const patch of [{reference:'../x'},{reference:'x'.repeat(33)},{expectedMinor:0}])await expect(observeHostedCollection(config,{...binding,...patch},never)).rejects.toThrow()
 expect(calls).toBe(0)
})
test('rejected or ambiguous provider status is not a terminal payment result',async()=>{
 await expect(observeHostedCollection(config,binding,fake(()=>new Response('',{status:403})))).rejects.toThrow()
 await expect(observeHostedCollection(config,binding,fake(()=>Response.json({...receipt,data:{...receipt.data,clientReference:'foreign'}})))).rejects.toThrow()
 await expect(observeHostedCollection(config,{...binding,providerTransactionId:'different'},fake(()=>Response.json(receipt)))).rejects.toThrow()
 await expect(observeHostedCollection(config,binding,fake(()=>{throw new Error('network')}))).rejects.toThrow()
})
