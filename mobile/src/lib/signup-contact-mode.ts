export type SignupContactMode='email'|'phone'|'both'
type Capability=boolean|null|undefined
type Contacts={email:string;phone:string}
type PhoneProof={forPhone:string;code:string}

export function signupContactFields(mode:SignupContactMode,mobileSignup:Capability){
 if(mode==='email')return {email:true,phone:false}
 if(mobileSignup!==true)return null
 return {email:mode==='both',phone:true}
}

export function signupContactPayload(mode:SignupContactMode,mobileSignup:Capability,form:Contacts,proof:PhoneProof){
 const fields=signupContactFields(mode,mobileSignup)
 if(!fields)throw Error('Phone signup is unavailable. Choose Email only.')
 const email=form.email.trim().toLowerCase(),phone=form.phone.trim(),phoneCode=proof.code.trim()
 if(fields.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw Error('Enter a valid email address.')
 if(!fields.phone)return {email}
 if(!phone)throw Error('Enter your mobile number.')
 if(proof.forPhone!==phone||!/^\d{6}$/.test(phoneCode))throw Error('Request an SMS verification code and enter all six digits.')
 return fields.email?{email,phone,phoneCode}:{phone,phoneCode}
}
