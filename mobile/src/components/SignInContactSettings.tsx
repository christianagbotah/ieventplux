import {useEffect,useState} from 'react'
import {Text,View} from 'react-native'
import {api} from '../api/client'
import {PremiumButton} from '../ui/PremiumUI'
import {StudioField,studioStyles} from '../ui/StudioForm'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'

export default function SignInContactSettings({owner,channel,onVerified}:{owner:string;channel:'EMAIL'|'SMS';onVerified:()=>Promise<void>}) {
 const s=useAdaptiveStyles(studioStyles)
 const [enabled,setEnabled]=useState(false),[target,setTarget]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState('')
 const label=channel==='EMAIL'?'Email address':'Mobile number'
 useEffect(()=>{let active=true;api.auth.signupOptions().then(r=>{if(active)setEnabled(r.mobileSignup)}).catch(()=>{});return()=>{active=false}},[])
 if(!enabled)return null
 async function submit(confirm:boolean){
  if(busy)return
  setBusy(true);setFeedback('')
  try {
   const result=await api.auth.linkContact(confirm,{expectedUserId:owner,channel,target,password,...(confirm?{code}:{})})
   if(confirm){setTarget('');setPassword('');setCode('');setSent(false);setFeedback('Sign-in contact verified.');await onVerified()}
   else {setSent(true);setFeedback(result.devVerificationCode?'Development test code: '+result.devVerificationCode:'Check for a verification code. If it does not arrive, check the address or number and try again.')}
  }catch(e){setFeedback(e instanceof Error?e.message:'Could not verify your sign-in contact.')}
  finally{setBusy(false)}
 }
 return <View style={s.card}><Text style={s.title}>Add {label.toLowerCase()}</Text><Text style={s.muted}>Verify a second way to sign in and recover your account.</Text>
  <StudioField label={label} keyboardType={channel==='EMAIL'?'email-address':'phone-pad'} autoCapitalize="none" value={target} editable={!busy} onChangeText={v=>{setTarget(v);setSent(false);setCode('');setFeedback('')}}/>
  <StudioField label="Current password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" editable={!busy}/>
  {sent&&<StudioField label="Verification code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} editable={!busy}/>}
  <PremiumButton secondary label={sent?'Request another code':'Send code'} disabled={busy||!target.trim()||!password} onPress={()=>void submit(false)}/>
  {sent&&<PremiumButton label="Verify and add" disabled={busy||!password||!/^\d{6}$/.test(code.trim())} onPress={()=>void submit(true)}/>}
  {feedback?<Text accessibilityLiveRegion="polite" style={s.muted}>{feedback}</Text>:null}
 </View>
}
