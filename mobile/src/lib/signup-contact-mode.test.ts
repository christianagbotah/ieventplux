import {expect,test} from 'bun:test'
import {signupContactFields,signupContactPayload} from './signup-contact-mode'

const form={email:' Test@Example.Invalid ',phone:' 024 000 0012 '}
const proof={forPhone:'024 000 0012',code:'123456'}

test('email is always available, while both phone modes fail closed without explicit availability',()=>{
 for(const status of [false,null,undefined]){
  expect(signupContactFields('email',status)).toEqual({email:true,phone:false})
  expect(signupContactFields('phone',status)).toBeNull()
  expect(signupContactFields('both',status)).toBeNull()
  expect(()=>signupContactPayload('phone',status,form,proof)).toThrow('Phone signup is unavailable')
 }
})

test('email only does not include lingering phone fields or OTP',()=>{
 expect(signupContactPayload('email',true,form,proof)).toEqual({email:'test@example.invalid'})
 expect(()=>signupContactPayload('email',true,{...form,email:''},proof)).toThrow('Enter a valid email')
})

test('phone only excludes email; both requires and includes both contacts',()=>{
 expect(signupContactPayload('phone',true,form,proof)).toEqual({phone:proof.forPhone,phoneCode:proof.code})
 expect(signupContactPayload('both',true,form,proof)).toEqual({email:'test@example.invalid',phone:proof.forPhone,phoneCode:proof.code})
 expect(()=>signupContactPayload('both',true,{...form,email:''},proof)).toThrow('Enter a valid email')
 expect(()=>signupContactPayload('phone',true,{...form,phone:''},proof)).toThrow('Enter your mobile')
})

test('a new phone value needs fresh proof and a six-digit code',()=>{
 expect(()=>signupContactPayload('both',true,{...form,phone:'0240000013'},proof)).toThrow('SMS verification')
 expect(()=>signupContactPayload('phone',true,form,{forPhone:proof.forPhone,code:'12345'})).toThrow('SMS verification')
})
