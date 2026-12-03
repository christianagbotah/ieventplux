import {expect,test} from 'bun:test'
import {parseSandboxReview,validateSandboxSubaccount,matchSandboxDestination,sandboxRecipientFingerprint} from './marketplace-paystack-sandbox'
const code='ACCT_test123'
const data={subaccount_code:code,domain:'test',currency:'GHS',active:true,is_verified:true,product:'collection',settlement_schedule:'AUTO',account_number:'1234567890',settlement_bank:'Test Bank'}
test('only masked verified Ghana sandbox account data is returned',()=>{
 expect(validateSandboxSubaccount({status:true,data},code)).toEqual({maskedAccount:'•••• 7890',bankName:'Test Bank'})
})
test('reject wrong domain, code, currency, verification and settlement schedule',()=>{
 for(const patch of [{domain:'live'},{currency:'NGN'},{active:false},{is_verified:false},{subaccount_code:'ACCT_other'},{settlement_schedule:'MANUAL'},{product:'transfer'},{account_number:'nope'}])expect(()=>validateSandboxSubaccount({status:true,data:{...data,...patch}},code)).toThrow()
})
test('review requires explicit mapping confirmation and rejects forged flags',()=>{
 const raw={storeSlug:'fire-boutique',subaccountCode:code,ownerReviewed:true}
 expect(parseSandboxReview(raw)).toEqual({storeSlug:raw.storeSlug,subaccountCode:code})
 expect(()=>parseSandboxReview({...raw,ownerReviewed:false})).toThrow()
 expect(()=>parseSandboxReview({...raw,checkoutEnabled:true})).toThrow()
})

test('Ghana MoMo destination must match independently returned active channel ID and type',()=>{
 const sub={status:true,data:{...data,bank:28,settlement_bank:'MTN',account_number:'0551234987'}}
 const telco={id:28,name:'MTN',type:'mobile_money',country:'Ghana',currency:'GHS',active:true,is_deleted:null}
 const directory={status:true,data:[telco]}
 expect(()=>matchSandboxDestination(sub,directory,'MOMO')).not.toThrow()
 expect(()=>matchSandboxDestination(sub,directory,'BANK')).toThrow()
 for(const patch of [{id:29},{type:'ghipss'},{currency:'NGN'},{country:'Nigeria'},{active:false},{is_deleted:true},{name:'Other network'}])expect(()=>matchSandboxDestination(sub,{status:true,data:[{...telco,...patch}]},'MOMO')).toThrow()
 expect(()=>matchSandboxDestination({...sub,data:{...sub.data,account_number:'1234'}},directory,'MOMO')).toThrow()
 expect(()=>matchSandboxDestination(sub,{status:true,data:[telco,telco]},'MOMO')).toThrow()
})

test('keyed account identity changes even when visible suffix matches; scope and rotation are enforced',()=>{
 const secret='synthetic-test-secret-01234567890123456789'
 const original={status:true,data:{...data,bank:28}}
 const f=(raw:unknown=original,c=code,d:'BANK'|'MOMO'='BANK',k:string|undefined=secret)=>sandboxRecipientFingerprint(raw,c,d,k)
 const fingerprint=f()
 expect(fingerprint).toMatch(/^[a-f0-9]{64}$/)
 expect(f()).toBe(fingerprint)
 expect(f({...original,data:{...original.data,account_number:'9999997890'}})).not.toBe(fingerprint)
 expect(f({...original,data:{...original.data,bank:29}})).not.toBe(fingerprint)
 expect(f(original,code,'MOMO')).not.toBe(fingerprint)
 expect(f({...original,data:{...original.data,subaccount_code:'ACCT_other123'}},'ACCT_other123')).not.toBe(fingerprint)
 expect(f(original,code,'BANK',secret+'rotation')).not.toBe(fingerprint)
 expect(()=>sandboxRecipientFingerprint(original,code,'BANK',undefined)).toThrow()
 expect(()=>f(original,code,'BANK','dev-only-insecure-secret')).toThrow()
 expect(()=>f({...original,data:{...original.data,bank:null}})).toThrow()
 expect(JSON.stringify({fingerprint})).not.toContain(original.data.account_number)
})
