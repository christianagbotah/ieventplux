import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useEffect,useRef,useState} from 'react'
import {KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native'
import {api} from '../api/client'
import {useSession} from '../store/session'
import {mobileDesign,PremiumBackdrop,PremiumButton} from '../ui/PremiumUI'
import {StudioField,StudioFeedback,studioStyles} from '../ui/StudioForm'
import {signupContactFields,signupContactPayload,type SignupContactMode} from '../lib/signup-contact-mode'
import type {RegisterScreenProps} from '../navigation'

const signupModes:{id:SignupContactMode;label:string}[]=[
 {id:'email',label:'Email only'},
 {id:'phone',label:'Phone only'},
 {id:'both',label:'Both'},
]
const modeStyles=StyleSheet.create({
 choices:{flexDirection:'row',flexWrap:'wrap',gap:8},
 choice:{minHeight:44,minWidth:86,flexGrow:1,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,paddingHorizontal:10,paddingVertical:8},
 selected:{borderColor:mobileDesign.emerald,backgroundColor:mobileDesign.mintSoft},
 disabled:{opacity:.5},
 label:{fontSize:14,fontWeight:'600',textAlign:'center',color:mobileDesign.ink},
})

export default function RegisterScreen({navigation}:RegisterScreenProps){
 const s=useAdaptiveStyles(studioStyles),m=useAdaptiveStyles(modeStyles)
 const {signIn}=useSession()
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[phone,setPhone]=useState('')
 const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[show,setShow]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[created,setCreated]=useState(false)
 const [available,setAvailable]=useState(false),[phoneOnly,setPhoneOnly]=useState(false)
 const [mobileSignup,setMobileSignup]=useState<boolean|null>(null)
 const [mode,setMode]=useState<SignupContactMode>('email')
 const [phoneCode,setPhoneCode]=useState(''),[requestedFor,setRequestedFor]=useState('')
 const [sending,setSending]=useState(false),[codeNotice,setCodeNotice]=useState('')
 const mounted=useRef(false),locked=useRef(false),phoneRequestVersion=useRef(0),phonePending=useRef(false)
 const fields=signupContactFields(mode,mobileSignup)

 useEffect(()=>{
  mounted.current=true
  let active=true
  api.auth.signupOptions()
   .then(v=>{if(active)setMobileSignup(v.mobileSignup===true)})
   .catch(()=>{if(active)setMobileSignup(false)})
  return ()=>{active=false;mounted.current=false;phoneRequestVersion.current+=1;phonePending.current=false}
 },[])

 function clearPhoneProof(){
  phoneRequestVersion.current+=1
  phonePending.current=false
  setSending(false)
  setRequestedFor('')
  setPhoneCode('')
  setCodeNotice('')
 }
 function changeMode(next:SignupContactMode){
  if(locked.current||next===mode||!signupContactFields(next,mobileSignup))return
  clearPhoneProof()
  setError('')
  if(next==='email')setPhone('')
  if(next==='phone')setEmail('')
  setMode(next)
 }
 function changePhone(value:string){
  if(locked.current)return
  clearPhoneProof()
  setPhone(value)
 }
 async function requestPhoneCode(){
  const number=phone.trim()
  if(!fields?.phone||locked.current||phonePending.current||!number)return
  clearPhoneProof()
  const version=phoneRequestVersion.current
  phonePending.current=true
  setSending(true)
  setError('')
  try{
   const result=await api.auth.requestPhoneSignupCode(number)
   if(!mounted.current||version!==phoneRequestVersion.current)return
   setRequestedFor(number)
   setCodeNotice(result.devVerificationCode?'Development test code: '+result.devVerificationCode:'If this number can be registered, a code will arrive by SMS.')
  }catch(e){
   if(mounted.current&&version===phoneRequestVersion.current)setError(e instanceof Error?e.message:'Could not request a code.')
  }finally{
   if(mounted.current&&version===phoneRequestVersion.current){
    phonePending.current=false
    setSending(false)
   }
  }
 }
 async function register(){
  if(locked.current||phonePending.current||created)return
  if(name.trim().length<2||name.trim().length>80||password.length<8||password!==confirm){
   setError('Enter your full name and matching passwords of at least eight characters.')
   return
  }
  let contacts:ReturnType<typeof signupContactPayload>
  try{contacts=signupContactPayload(mode,mobileSignup,{email,phone},{forPhone:requestedFor,code:phoneCode})}
  catch(e){setError(e instanceof Error?e.message:'Check your sign-up contact.');return}
  locked.current=true
  setBusy(true)
  setError('')
  try{
   const result=await api.auth.register({displayName:name.trim(),...contacts,password})
   if(!mounted.current)return
   setPhoneOnly(mode==='phone')
   setCreated(true)
   setAvailable(result.verificationEmailAvailable)
   setPassword('')
   setConfirm('')
   setPhoneCode('')
   signIn(result.user,[])
  }catch(e){
   if(mounted.current)setError(e instanceof Error?e.message:'Account creation could not be completed.')
  }finally{
   locked.current=false
   if(mounted.current)setBusy(false)
  }
 }
 return (
  <KeyboardAvoidingView style={s.screen} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <View style={[s.hero,{padding:10,gap:4}]}>
     <PremiumBackdrop mode="midnight"/>
     <Text style={s.heading}>{created?'Welcome to iEventPlux.':'Create your account'}</Text>
     <Text style={s.sub}>{created?(phoneOnly?'Your mobile number is verified.':'Your account has been created. Verify your email to access features that require verification.'):'Join events, meet people, and start creating with one account.'}</Text>
    </View>
    <StudioFeedback error={error} onDismiss={()=>setError('')}/>
    {created?(phoneOnly?(
     <View style={s.card}>
      <PremiumButton fullWidth label="Continue to Discover" onPress={()=>navigation.reset({index:0,routes:[{name:'Discover'}]})}/>
     </View>
    ):(
     <View style={s.card}>
      <Text style={s.title}>Verify your email</Text>
      <Text style={s.muted}>{available?'A verification email has been queued. Check your inbox and spam folder.':'Email delivery is not confirmed. Open verification to request a new code.'}</Text>
      <PremiumButton fullWidth label="Verify email address" onPress={()=>navigation.reset({index:2,routes:[{name:'Discover'},{name:'Account'},{name:'VerifyEmail'}]})}/>
     </View>
    )):(
     <View style={s.card}>
      <Text style={s.title} accessibilityRole="header">Choose how to sign up</Text>
      <View style={m.choices}>
       {signupModes.map(({id,label})=>{
        const disabled=busy||(id!=='email'&&mobileSignup!==true)
        const selected=id===mode
        return (
         <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label}
          accessibilityState={{checked:selected,disabled}} disabled={disabled} onPress={()=>changeMode(id)}
          style={[m.choice,selected&&m.selected,disabled&&m.disabled]}>
          <Text style={m.label}>{label}</Text>
         </Pressable>
        )
       })}
      </View>
      {mobileSignup!==true?(
       <Text style={s.muted} accessibilityLiveRegion="polite">{mobileSignup===null?'Checking whether SMS verification is available.':'Phone signup is unavailable. You can still sign up with email.'}</Text>
      ):null}
      <StudioField label="Full name" value={name} onChangeText={setName} autoCapitalize="words" maxLength={80} editable={!busy}/>
      {fields?.email?(
       <StudioField label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" maxLength={254} editable={!busy}/>
      ):null}
      {fields?.phone?(
       <>
        <StudioField label="Mobile number" value={phone} onChangeText={changePhone} keyboardType="phone-pad" autoComplete="tel" maxLength={40} editable={!busy}/>
        <PremiumButton label={sending?'Requesting SMS code…':requestedFor?'Request another SMS code':'Send SMS verification code'} secondary disabled={busy||sending||!phone.trim()} onPress={()=>void requestPhoneCode()}/>
        {codeNotice?<Text accessibilityLiveRegion="polite" style={s.muted}>{codeNotice}</Text>:null}
        {requestedFor?<StudioField label="SMS verification code" value={phoneCode} onChangeText={setPhoneCode} keyboardType="number-pad" autoComplete="sms-otp" maxLength={6} editable={!busy}/>:null}
       </>
      ):null}
      <StudioField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoComplete="new-password" hint="At least eight characters" editable={!busy}/>
      <StudioField label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry={!show} autoCapitalize="none" editable={!busy}/>
      <PremiumButton label={show?'Hide passwords':'Show passwords'} secondary onPress={()=>setShow(v=>!v)} disabled={busy}/>
      <Text style={s.muted}>{fields?.phone?'Verify your mobile number by SMS. Marketing is not opted in by this form.':'Your email is used for account verification. Marketing is not opted in by this form.'}</Text>
      <PremiumButton fullWidth label={busy?'Creating account…':'Create account'} disabled={busy||sending||!fields} onPress={()=>void register()}/>
      <PremiumButton label="Already registered? Sign in" secondary disabled={busy} onPress={()=>navigation.goBack()}/>
     </View>
    )}
   </ScrollView>
  </KeyboardAvoidingView>
 )
}
