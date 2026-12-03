import {createHmac} from 'node:crypto'
import {productionSecretConfigured} from './hubtel/security-policy'
/** Read-only provider probe. Never create subaccounts or transactions here. */
export class SandboxVerificationError extends Error {}
export function parseSandboxReview(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new SandboxVerificationError('Review details required.')
 const x=raw as Record<string,unknown>
 if(Object.keys(x).length!==3||typeof x.storeSlug!=='string'||!/^[a-z0-9][a-z0-9-]{2,58}[a-z0-9]$/.test(x.storeSlug)||typeof x.subaccountCode!=='string'||!/^ACCT_[A-Za-z0-9]{5,80}$/.test(x.subaccountCode)||x.ownerReviewed!==true)throw new SandboxVerificationError('Enter a test subaccount code and confirm the seller mapping was reviewed.')
 return {storeSlug:x.storeSlug,subaccountCode:x.subaccountCode}
}
export function validateSandboxSubaccount(raw:unknown,code:string){
 if(!raw||typeof raw!=='object')throw new SandboxVerificationError('Provider verification failed.')
 const x=raw as {status?:unknown;data?:Record<string,unknown>}
 const d=x.data
 if(x.status!==true||!d||d.subaccount_code!==code||d.domain!=='test'||d.currency!=='GHS'||d.active!==true||d.is_verified!==true||d.product!=='collection'||d.settlement_schedule!=='AUTO'||typeof d.account_number!=='string'||!/^\d{4,25}$/.test(d.account_number)||typeof d.settlement_bank!=='string'||!d.settlement_bank.trim()||d.settlement_bank.length>120)throw new SandboxVerificationError('Provider did not confirm an active, verified Ghana test collection subaccount with automatic settlement.')
 return {maskedAccount:'•••• '+d.account_number.slice(-4),bankName:d.settlement_bank.trim()}
}
export type SettlementDestination='BANK'|'MOMO'
/** Verify channel identity against Paystack's Ghana directory, not a client
 * supplied label or a guessed provider code. No settlement is certified here. */
export function matchSandboxDestination(raw:unknown,directory:unknown,destination:SettlementDestination){
 if(destination!=='BANK'&&destination!=='MOMO')throw new SandboxVerificationError('Invalid settlement destination.')
 const data=(raw as {data?:Record<string,unknown>})?.data
 const banks=directory as {status?:unknown;data?:unknown}
 if(!data||!Number.isSafeInteger(data.bank)||Number(data.bank)<=0||banks?.status!==true||!Array.isArray(banks.data))throw new SandboxVerificationError('Provider channel identity is missing.')
 const matches=banks.data.filter((b:Record<string,unknown>)=>b&&b.id===data.bank)
 if(matches.length!==1)throw new SandboxVerificationError('Provider channel is not uniquely identified.')
 const bank=matches[0]
 const expected=destination==='MOMO'?'mobile_money':'ghipss'
 if(bank.type!==expected||bank.country!=='Ghana'||bank.currency!=='GHS'||bank.active!==true||bank.is_deleted===true||typeof bank.name!=='string'||typeof data.settlement_bank!=='string'||bank.name.trim().toLowerCase()!==data.settlement_bank.trim().toLowerCase())throw new SandboxVerificationError('Paystack channel does not match the requested settlement destination.')
 if(destination==='MOMO'&&(typeof data.account_number!=='string'||! /^(?:0[0-9]{9}|233[0-9]{9})$/.test(data.account_number)))throw new SandboxVerificationError('Provider did not confirm a Ghana mobile wallet number.')
}
/** Keyed, domain-separated full account identity. Never return raw digits or
 * a reversible/unkeyed hash; never include this fingerprint in public output. */
export function sandboxRecipientFingerprint(raw:unknown,code:string,destination:SettlementDestination,appSecret:string|undefined){
 if(!appSecret||!productionSecretConfigured(appSecret))throw new SandboxVerificationError('Secure recipient verification key unavailable.')
 validateSandboxSubaccount(raw,code)
 const data=(raw as {data:{bank:unknown;account_number:string}}).data
 if(!Number.isSafeInteger(data.bank)||Number(data.bank)<=0||!['BANK','MOMO'].includes(destination))throw new SandboxVerificationError('Provider channel identity is missing.')
 const key=createHmac('sha256',appSecret).update('ieventplux/paystack/test-recipient-key/v1').digest()
 return createHmac('sha256',key).update(JSON.stringify(['ieventplux/paystack/test-recipient/v1','test','GHS',code,destination,data.bank,data.account_number])).digest('hex')
}
export async function verifySandboxSubaccount(code:string,destination:SettlementDestination='BANK'){
 if(!/^ACCT_[A-Za-z0-9]{5,80}$/.test(code))throw new SandboxVerificationError('Invalid test subaccount code.')
 const key=process.env.MARKETPLACE_PAYSTACK_TEST_SECRET_KEY?.trim()
 if(!key||!/^sk_test_[A-Za-z0-9]+$/.test(key))throw new SandboxVerificationError('Paystack test integration is not configured. Live keys are not accepted.')
 let response:Response
 try{response=await fetch('https://api.paystack.co/subaccount/'+encodeURIComponent(code),{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)})}catch{throw new SandboxVerificationError('Paystack test verification is temporarily unavailable.')}
 if(!response.ok)throw new SandboxVerificationError('Paystack did not confirm this test subaccount.')
 let body:unknown
 try{body=await response.json()}catch{throw new SandboxVerificationError('Invalid provider verification response.')}
 const verified=validateSandboxSubaccount(body,code)
 // This is a read-only directory request. Missing/ambiguous provider data
 // cannot be replaced with a user-supplied account type.
 let directory:unknown
 try{
  const response=await fetch('https://api.paystack.co/bank?country=ghana',{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!response.ok)throw new Error('Directory not confirmed.')
  directory=await response.json()
 }catch{throw new SandboxVerificationError('Paystack Ghana channel directory is unavailable for review.')}
 matchSandboxDestination(body,directory,destination)
 return {...verified,recipientFingerprint:sandboxRecipientFingerprint(body,code,destination,process.env.APP_SECRET)}
}
