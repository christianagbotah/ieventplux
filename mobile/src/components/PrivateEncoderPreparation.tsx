import {useCallback,useRef,useState} from 'react'
import {AppState,StyleSheet,Text,TextInput,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api,ApiClientError} from '../api/client'
import {privateEncoderPrepareBody,privateEncoderPreparationResult,privateEncoderStatus,type PrivateEncoderStatus} from '../lib/private-encoder-preparation'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import {ActionDialog,type ActionPrompt} from './ActionDialog'

const label={
 UNPREPARED:'Private input not prepared',
 DISABLED:'Disabled input verified. Reveal the key only in the web studio.',
 RECONCILIATION_REQUIRED:'Independent review required. Do not retry preparation.',
}

export function PrivateEncoderPreparation({id,owner,busy:parentBusy,onPrepared}:{id:string;owner:string;busy:boolean;onPrepared:(notice:string)=>void}){
 const s=useAdaptiveStyles(base),{user,status}=useSession()
 const [data,setData]=useState<PrivateEncoderStatus|null>(null),[busy,setBusy]=useState(false)
 const [notice,setNotice]=useState(''),[password,setPassword]=useState(''),[elevate,setElevate]=useState(false)
 const [prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const lock=useRef(false),active=useRef(false),revision=useRef(0),blocked=useRef(false)
 const request=useRef<AbortController|null>(null)
 const eligible=status==='authenticated'&&user?.id===owner
 useFocusEffect(useCallback(()=>{
  const clear=()=>{
   active.current=eligible&&AppState.currentState==='active'
   revision.current++;request.current?.abort()
   setData(null);setPassword('');setElevate(false);setPrompt(null);setNotice('')
   setBusy(lock.current)
  }
  clear();const sub=AppState.addEventListener('change',clear)
  return()=>{active.current=false;revision.current++;request.current?.abort();sub.remove()}
 },[id,owner,eligible]))
 const refresh=async()=>{
  if(!eligible||!active.current||AppState.currentState!=='active'||parentBusy||lock.current)return
  const rev=++revision.current
  request.current?.abort();const controller=new AbortController();request.current=controller
  const current=()=>active.current&&AppState.currentState==='active'&&rev===revision.current
  setBusy(true);setData(null);setNotice('');setElevate(false);setPassword('');setPrompt(null)
  try{
   const result=privateEncoderStatus(await api.organizer.privateEncoderStatus(id,owner,controller.signal))
   if(current()){
    if(result&&blocked.current&&result.state==='UNPREPARED'){
     setNotice('The previous request was not confirmed. Use the web studio to review it before preparing again.')
    }else if(result)setData(result)
    else setNotice('Private encoder preparation is not available for this broadcast.')
   }
  }catch{if(current())setNotice('Could not verify encoder status. Refresh to check again.')}
  finally{if(current())setBusy(false)}
 }
 const action=async(kind:'PROVISION'|'ELEVATE',expectedRevision:number)=>{
  if(!eligible||!active.current||AppState.currentState!=='active'||parentBusy||lock.current||blocked.current||
   !data?.canProvision||revision.current!==expectedRevision||(kind==='ELEVATE'&&!password))return
  lock.current=true;setBusy(true);setNotice('');setPrompt(null)
  const current=()=>active.current&&AppState.currentState==='active'&&revision.current===expectedRevision
  try{
   if(kind==='ELEVATE'){
    const result=await api.organizer.confirmPrivateStreamIdentity(password,owner)
    if(result.elevated!==true)throw Error('Identity not confirmed.')
    if(current()){setElevate(false);setNotice('Identity confirmed. Select Prepare private input again.')}
    return
   }
   blocked.current=true
   const result=privateEncoderPreparationResult(await api.organizer.preparePrivateEncoder(id,privateEncoderPrepareBody(owner)))
   if(!current())return
   if(result==='PREPARED')onPrepared('Private input prepared and disabled. Use the web studio to reveal the encoder settings.')
   else{setData(null);setNotice('Preparation is uncertain. Independent review is required. Do not retry.')}
  }catch(e){
   if(kind==='PROVISION'&&e instanceof ApiClientError&&e.code==='ELEVATION_REQUIRED'){
    blocked.current=false
    if(current()){setElevate(true);setNotice('Confirm your current password first.')}
   }else if(current()){
    if(kind==='PROVISION'){setData(null);setNotice('Preparation was not confirmed. Review status before another action.')}
    else setNotice('Identity was not confirmed. Try confirming your password again.')
   }
  }finally{
   lock.current=false
   if(active.current){setPassword('');setBusy(false)}
  }
 }
 if(!eligible)return null
 return <View style={s.card}>
  <Text accessibilityRole="header" style={s.heading}>Private external encoder</Text>
  <Text style={s.note}>Prepare a disabled input for a trusted external encoder. This does not open the camera, start a stream or enable public viewing.</Text>
  {data&&<Text accessibilityLiveRegion="polite" style={s.note}>{label[data.state]}</Text>}
  {data?.canProvision&&!elevate&&!blocked.current&&<PremiumButton disabled={busy||parentBusy} label="Prepare private input" onPress={()=>{
   const rev=revision.current
   setPrompt({title:'Prepare private encoder input?',description:'Reserve a three-minute private test window and create a disabled input. Public viewing stays off. Uncertain results must be reviewed, not retried.',confirmLabel:'Prepare private input',onConfirm:()=>void action('PROVISION',rev)})
  }}/>}
  {data?.canProvision&&elevate&&<>
   <Text style={s.note}>Current password</Text>
   <TextInput accessibilityLabel="Current password" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" style={s.input} editable={!busy} value={password} onChangeText={setPassword}/>
   <PremiumButton disabled={!password||busy||parentBusy} label="Confirm identity" onPress={()=>void action('ELEVATE',revision.current)}/>
   <PremiumButton secondary disabled={busy} label="Cancel" onPress={()=>{setElevate(false);setPassword('')}}/>
  </>}
  <PremiumButton secondary disabled={busy||parentBusy} label={busy?'Checking encoder…':data?'Refresh encoder status':'Check encoder availability'} onPress={()=>void refresh()}/>
  {notice&&<Text accessibilityLiveRegion="polite" style={s.note}>{notice}</Text>}
  <ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/>
 </View>
}
const base=StyleSheet.create({card:{gap:8,padding:10,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,backgroundColor:'#fff'},heading:{fontSize:14,fontWeight:'800',color:mobileDesign.ink},note:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted},input:{borderWidth:1,borderColor:mobileDesign.border,borderRadius:8,padding:10,color:mobileDesign.ink,minHeight:44}})
