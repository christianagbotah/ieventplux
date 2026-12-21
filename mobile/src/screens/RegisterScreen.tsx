import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useEffect,useRef,useState} from 'react'
import {KeyboardAvoidingView,Platform,ScrollView,Text,View} from 'react-native'
import {api} from '../api/client'
import {useSession} from '../store/session'
import {PremiumBackdrop,PremiumButton} from '../ui/PremiumUI'
import {StudioField,StudioFeedback,studioStyles} from '../ui/StudioForm'
import type {RegisterScreenProps} from '../navigation'
export default function RegisterScreen({navigation}:RegisterScreenProps){const s=useAdaptiveStyles(studioStyles);
 const {signIn}=useSession(),[name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[created,setCreated]=useState(false),[available,setAvailable]=useState(false)
 const [mobileEnabled,setMobileEnabled]=useState(false),[phone,setPhone]=useState(''),[phoneCode,setPhoneCode]=useState(''),[requestedFor,setRequestedFor]=useState(''),[phoneOnly,setPhoneOnly]=useState(false),[codeNotice,setCodeNotice]=useState('')
 useEffect(()=>{let mounted=true;api.auth.signupOptions().then(v=>{if(mounted)setMobileEnabled(v.mobileSignup)}).catch(()=>{});return()=>{mounted=false}},[])
 const scroll=useRef<ScrollView>(null),locked=useRef(false)
 const fail=(m:string)=>setError(m)
 async function requestPhoneCode(){
  const number=phone.trim()
  if(locked.current||!number)return
  locked.current=true;setBusy(true);setError('');setCodeNotice('')
  try{const v=await api.auth.requestPhoneSignupCode(number);setRequestedFor(number);setPhoneCode('');setCodeNotice(v.devVerificationCode?'Development test code: '+v.devVerificationCode:'If this number can be registered, a code will arrive by SMS.')}
  catch(e){fail(e instanceof Error?e.message:'Could not request a code.')}
  finally{locked.current=false;setBusy(false)}
 }
 async function register(){
  if(locked.current||created)return
  const address=email.trim().toLowerCase(),number=mobileEnabled?phone.trim():''
  if(name.trim().length<2||name.trim().length>80||(!address&&!number)||(address&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address))||password.length<8||password!==confirm){
   fail('Enter your full name, an email address or mobile number, and matching passwords of at least eight characters.');return
  }
  if(number&&(requestedFor!==number||!/^\d{6}$/.test(phoneCode.trim()))){fail('Request an SMS code and enter all six digits.');return}
  locked.current=true;setBusy(true);setError('')
  try{const result=await api.auth.register({displayName:name.trim(),email:address||undefined,phone:number||undefined,phoneCode:number?phoneCode.trim():undefined,password});setPhoneOnly(!address);setCreated(true);setAvailable(result.verificationEmailAvailable);setPassword('');setConfirm('');setPhoneCode('');signIn(result.user,[])}
  catch(e){fail(e instanceof Error?e.message:'Account creation could not be completed.')}
  finally{locked.current=false;setBusy(false)}
 }
 return <KeyboardAvoidingView style={s.screen} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><View style={[s.hero,{padding:10,gap:4}]}><PremiumBackdrop mode="midnight"/><Text style={s.heading}>{created?'Welcome to iEventPlux.':'Create your account'}</Text><Text style={s.sub}>{created?(phoneOnly?'Your mobile number is verified.':'Your account has been created. Verify your email to access features that require verification.'):'Join events, meet people, and start creating with one account.'}</Text></View><StudioFeedback error={error} onDismiss={()=>setError('')}/>{created?(phoneOnly?<View style={s.card}><PremiumButton fullWidth label="Continue to Discover" onPress={()=>navigation.reset({index:0,routes:[{name:'Discover'}]})}/></View>:<View style={s.card}><Text style={s.title}>Verify your email</Text><Text style={s.muted}>{available?'A verification email has been queued. Check your inbox and spam folder.':'Email delivery is not confirmed. Open verification to request a new code.'}</Text><PremiumButton fullWidth label="Verify email address" onPress={()=>navigation.reset({index:2,routes:[{name:'Discover'},{name:'Account'},{name:'VerifyEmail'}]})}/></View>):<View style={s.card}><StudioField label="Full name" value={name} onChangeText={setName} autoCapitalize="words" maxLength={80} editable={!busy}/><StudioField label={mobileEnabled?'Email address (optional if using mobile)':'Email address'} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" maxLength={160} editable={!busy}/> {mobileEnabled&&<><StudioField label="Mobile number (optional if using email)" value={phone} onChangeText={v=>{setPhone(v);setRequestedFor('');setCodeNotice('');setPhoneCode('')}} keyboardType="phone-pad" autoComplete="tel" maxLength={40} editable={!busy}/>
 <PremiumButton label={requestedFor?'Request another SMS code':'Send SMS verification code'} secondary disabled={busy||!phone.trim()} onPress={()=>void requestPhoneCode()}/>
 {codeNotice?<Text accessibilityLiveRegion="polite" style={s.muted}>{codeNotice}</Text>:null}
 {requestedFor?<StudioField label="SMS verification code" value={phoneCode} onChangeText={setPhoneCode} keyboardType="number-pad" maxLength={6} editable={!busy}/>:null}</>}
 <StudioField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoComplete="new-password" hint="At least eight characters" editable={!busy}/><StudioField label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry={!show} autoCapitalize="none" editable={!busy}/><PremiumButton label={show?'Hide passwords':'Show passwords'} secondary onPress={()=>setShow(v=>!v)} disabled={busy}/><Text style={s.muted}>{mobileEnabled?'Verify your mobile number by SMS. Marketing is not opted in by this form.':'Your email is used for account verification. Marketing is not opted in by this form.'}</Text><PremiumButton fullWidth label={busy?'Creating account…':'Create account'} disabled={busy} onPress={()=>void register()}/><PremiumButton label="Already registered? Sign in" secondary disabled={busy} onPress={()=>navigation.goBack()}/></View>}</ScrollView></KeyboardAvoidingView>
}
