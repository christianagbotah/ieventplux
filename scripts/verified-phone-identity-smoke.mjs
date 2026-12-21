import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'

const base = process.env.IDENTITY_SMOKE_URL
assert(base && /^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'Use the isolated development server only.')
let checks = 0
async function call(action, input, cookie) {
  const res = await fetch(base+'/api/v1/auth/'+action, input === undefined ?
    {headers:cookie ? {cookie} : {}} :
    {method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(input)})
  const payload = await res.json()
  return {status:res.status, data:payload.data??payload, cookie:res.headers.get('set-cookie')?.split(';')[0], payload}
}
function eq(actual, expected, label) { assert.equal(actual,expected,label); checks++; }
function okay(result,label) { assert.ok(result.status>=200&&result.status<300,label+': '+JSON.stringify(result.payload));checks++; }
const dev=await call('signup-options')
eq(dev.data.mobileSignup,true,'feature enabled only in this isolated rehearsal')
const stamp = randomInt(1000000,9999900)
const phone='024'+stamp, second='024'+(stamp+1)
const password='Synthetic-first-password!14', newPassword='Synthetic-second-password!14'
const create={displayName:'Synthetic Person',password}
eq((await call('register',create)).status,400,'neither contact refused')
eq((await call('register',{...create,phone})).status,400,'phone-only account refuses missing proof')
const emailSignup=await call('register',{...create,email:'identity-'+stamp+'@example.invalid'})
okay(emailSignup,'email-only registration unchanged')
const start = await call('phone-signup-code',{phone})
okay(start,'SMS signup challenge')
assert.match(start.data.devVerificationCode,/^\d{6}$/,'isolated SMS simulator produced a labelled code')
const signup = await call('register',{...create,phone,phoneCode:start.data.devVerificationCode})
okay(signup,'phone-only registration')
eq(signup.data.user.email,null,'no fabricated email address')
assert(signup.data.user.phoneVerifiedAt)
const profile = await call('profile',{phone:second},signup.cookie)
eq(profile.status,400,'generic profile changes cannot move login identity')
const signed=await call('login',{identifier:'+23324'+stamp,password})
okay(signed,'international-format sign-in')
const reset=await call('password-reset',{identifier:phone})
okay(reset,'password reset request')
assert.match(reset.data.devResetCode,/^\d{6}$/)
const confirm=await call('password-reset-confirm',{identifier:phone,code:reset.data.devResetCode,password:newPassword})
okay(confirm,'password reset confirmation')
eq((await call('me',undefined,signed.cookie)).data.user,null,'old sign-in session revoked')
eq((await call('login',{identifier:phone,password})).status,401,'old password rejected')
const afterReset=await call('login',{identifier:phone,password:newPassword})
okay(afterReset,'new password accepted')
eq((await call('password-reset-confirm',{identifier:phone,code:reset.data.devResetCode,password})).status,400,'reused reset code rejected')
const secondStart=await call('phone-signup-code',{phone:second})
const dual=await call('register',{...create,email:'both-'+stamp+'@example.invalid',phone:second,phoneCode:secondStart.data.devVerificationCode})
okay(dual,'email and verified mobile registration')
eq(dual.data.user.email,'both-'+stamp+'@example.invalid','provided email stored')
assert(dual.data.user.phoneVerifiedAt)
okay(await call('login',{identifier:second,password}),'both-contact account signs in with mobile')
okay(await call('login',{email:'both-'+stamp+'@example.invalid',password}),'both-contact account signs in with email')
const serviceProfile=await fetch(base+'/api/v1/service-providers',{method:'POST',headers:{'content-type':'application/json',cookie:afterReset.cookie},body:JSON.stringify({category:'CARPENTRY',country:'GH',community:'Synthetic community',displayName:'Synthetic service',serviceDescription:'A synthetic service record, pending approval.'})})
eq(serviceProfile.status,201,'verified member can register a local service')
const linkEmail = {expectedUserId:signup.data.user.id,channel:'EMAIL',target:'linked-'+stamp+'@example.invalid',password:newPassword}
eq((await call('link-contact-code',{...linkEmail,password:'wrong'},afterReset.cookie)).status,401,'linking requires the current password')
eq((await call('link-contact-code',{...linkEmail,expectedUserId:dual.data.user.id},afterReset.cookie)).status,409,'linking refuses a mismatched account')
const emailProof=await call('link-contact-code',linkEmail,afterReset.cookie)
okay(emailProof,'email linking challenge')
okay(await call('link-contact-confirm',{...linkEmail,code:emailProof.data.devVerificationCode},afterReset.cookie),'verified email added to mobile-only member')
const linked=await call('me',undefined,afterReset.cookie)
eq(linked.data.user.email,linkEmail.target,'linked email is active')
assert(linked.data.user.emailVerifiedAt)
eq((await call('link-contact-confirm',{...linkEmail,code:emailProof.data.devVerificationCode},afterReset.cookie)).status,409,'existing contact cannot be overwritten')
const linkPhone = {expectedUserId:emailSignup.data.user.id,channel:'SMS',target:'024'+(stamp+2),password}
const mobileProof=await call('link-contact-code',linkPhone,emailSignup.cookie)
okay(mobileProof,'mobile linking challenge')
okay(await call('link-contact-confirm',{...linkPhone,code:mobileProof.data.devVerificationCode},emailSignup.cookie),'verified mobile added to email-only member')
assert((await call('me',undefined,emailSignup.cookie)).data.user.phoneVerifiedAt)
if (process.env.IDENTITY_SMOKE_ADMIN_PASSWORD) {
  const adminHeaders={'content-type':'application/json','x-forwarded-for':'192.0.2.11'}
  const adminLogin=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:adminHeaders,body:JSON.stringify({email:'admin-identity@example.invalid',password:process.env.IDENTITY_SMOKE_ADMIN_PASSWORD})})
  eq(adminLogin.status,200,'synthetic support console login')
  adminHeaders.cookie=adminLogin.headers.get('set-cookie').split(';')[0]
  const list=await fetch(base+'/api/v1/admin/users?q='+encodeURIComponent(second),{headers:adminHeaders})
  eq(list.status,200,'admin looks up member by local mobile format')
  const listBody=await list.json()
  assert((listBody.data?.items??listBody.items).some(x=>x.id===dual.data.user.id))
  const route=base+'/api/v1/admin/users/'+signup.data.user.id+'/suspend'
  eq((await fetch(route,{method:'POST',headers:adminHeaders,body:JSON.stringify({suspend:true})})).status,200,'support can suspend ordinary member')
  eq((await call('me',undefined,afterReset.cookie)).data.user,null,'suspension revokes prior sessions')
  eq((await fetch(route,{method:'POST',headers:adminHeaders,body:JSON.stringify({suspend:false})})).status,200,'support can reactivate ordinary member')
  eq((await call('me',undefined,afterReset.cookie)).data.user,null,'reactivating does not restore revoked sessions')
}
console.log('Verified mobile identity smoke: '+checks+' checks passed (no live SMS).')
