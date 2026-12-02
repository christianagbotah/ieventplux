import {expect,test} from 'bun:test'
import {validatePaystackAmounts,validateSandboxNotificationAmount} from './paystack-amount-evidence'
test('dashboard-observed Ghana test purchase separates fee from gross',()=>{
 expect(validatePaystackAmounts({amount:102,requested_amount:100,fees:2},100)).toEqual({requestedMinor:100,chargedMinor:102,feeMinor:2,customerFeeMinor:2,netAfterFeeMinor:100})
})
test('merchant fee borne within purchase remains distinct',()=>{
 expect(validatePaystackAmounts({amount:10000,requested_amount:10000,fees:195},10000)).toEqual({requestedMinor:10000,chargedMinor:10000,feeMinor:195,customerFeeMinor:0,netAfterFeeMinor:9805})
})
test('unexplained differences, partial receipts and invalid integer evidence fail closed',()=>{
 for(const data of [
  {amount:102,fees:2},{amount:102,requested_amount:99,fees:2},{amount:102,requested_amount:100,fees:1},
  {amount:99,requested_amount:100,fees:1},{amount:100,requested_amount:99,fees:0},
  {amount:100},{amount:100,fees:-1},{amount:100,fees:101},{amount:100,fees:0.5},{amount:'100',fees:0}
 ])expect(()=>validatePaystackAmounts(data,100)).toThrow()
})

test('signed legacy hints accept exact purchase only without fee fields',()=>{
 expect(()=>validateSandboxNotificationAmount({amountMinor:100,requestedMinor:null,feeMinor:null},100)).not.toThrow()
 expect(()=>validateSandboxNotificationAmount({amountMinor:102,requestedMinor:100,feeMinor:null},100)).toThrow()
 expect(()=>validateSandboxNotificationAmount({amountMinor:100,requestedMinor:99,feeMinor:null},100)).toThrow()
})
test('signed gross must match explicit requested purchase plus fee',()=>{
 expect(()=>validateSandboxNotificationAmount({amountMinor:102,requestedMinor:100,feeMinor:2},100)).not.toThrow()
 for(const e of [{amountMinor:102,requestedMinor:null,feeMinor:2},{amountMinor:102,requestedMinor:99,feeMinor:2},{amountMinor:102,requestedMinor:100,feeMinor:1},{amountMinor:99,requestedMinor:100,feeMinor:1},{amountMinor:100,requestedMinor:100,feeMinor:101}])expect(()=>validateSandboxNotificationAmount(e,100)).toThrow()
})
