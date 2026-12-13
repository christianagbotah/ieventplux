import {useCallback,useRef,useState} from 'react'
import {AppState,StyleSheet,Text,TextInput,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api,ApiClientError} from '../api/client'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import {ActionDialog,type ActionPrompt} from './ActionDialog'
import {PrivateReplayCertification} from './PrivateReplayCertification'
import {privateRecordingStatus,privateRecordingVerified,privateRecordingLabel,type PrivateRecordingStatus} from '../lib/private-recording-studio'

export function PrivateRecordingStudio({id,owner,busy:parentBusy}:{id:string;owner:string;busy:boolean}){
 const s=useAdaptiveStyles(base),{user}=useSession()
 const [data,setData]=useState<PrivateRecordingStatus|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[elevate,setElevate]=useState(false),[password,setPassword]=useState(''),[refresh,setRefresh]=useState(0),[prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const lock=useRef(false),revision=useRef(0),active=useRef(false)
 useFocusEffect(useCallback(()=>{
  let alive=true
  const read=()=>{
   active.current=AppState.currentState==='active'
   const rev=++revision.current
   setPassword('');setElevate(false);setPrompt(null);setData(null)
   if(active.current)void api.organizer.privateRecordingStatus(id,owner).then(raw=>{if(alive&&active.current&&revision.current===rev)setData(privateRecordingStatus(raw))}).catch(()=>{})
  }
  read();const sub=AppState.addEventListener('change',read)
  return()=>{alive=false;active.current=false;revision.current++;sub.remove();setPassword('');setPrompt(null);setData(null)}
 },[id,owner,refresh]))
 const action=async(kind:'VERIFY'|'ELEVATE')=>{
  if(lock.current||parentBusy||!active.current||AppState.currentState!=='active'||user?.id!==owner||!data?.canVerify)return
  lock.current=true;setBusy(true);setNotice('');setPrompt(null);const rev=revision.current
  const current=()=>active.current&&revision.current===rev&&AppState.currentState==='active'
  try{
   if(kind==='ELEVATE'){
    const result=await api.organizer.confirmPrivateStreamIdentity(password,owner)
    if(result.elevated!==true)throw Error('Identity not confirmed.')
    if(current()){setElevate(false);setNotice('Identity confirmed. Select Verify private recording again.')}
   }else{
    const raw=await api.organizer.verifyPrivateRecording(id,owner)
    if(current()){if(!privateRecordingVerified(raw))throw Error('Recording verification not confirmed.');setNotice('Private recording verified. Public replay remains disabled.');setData(null);setRefresh(v=>v+1)}
   }
  }catch(e){if(current()){if(e instanceof ApiClientError&&e.code==='ELEVATION_REQUIRED'){setElevate(true);setNotice('Confirm your current password first.')}else{setNotice('Action not confirmed. Refresh status before another verification.');if(kind==='VERIFY'){setData(null);setRefresh(v=>v+1)}}}}
  finally{setPassword('');lock.current=false;if(active.current)setBusy(false)}
 }
 if(!data&&!notice)return null
 return <View style={s.card}>
  <Text accessibilityRole="header" style={s.heading}>Private recording certification</Text>
  <Text style={s.note}>Verify the independently selected recording after confirmed provider shutdown. No public replay is enabled.</Text>
  {data&&<Text accessibilityLiveRegion="polite" style={s.note}>{privateRecordingLabel(data.state)}</Text>}
  {data?.canVerify&&!elevate&&<PremiumButton disabled={busy||parentBusy} label="Verify private recording" onPress={()=>{const rev=revision.current;setPrompt({title:'Verify private recording?',description:'Verify the independently selected recording. The provider must confirm disconnection and private recording identity. No public replay will be enabled.',confirmLabel:'Verify private recording',onConfirm:()=>{if(rev===revision.current)void action('VERIFY')}})}}/>}
  {data?.canVerify&&elevate&&<><Text style={s.note}>Current password</Text><TextInput accessibilityLabel="Current password" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" style={s.input} value={password} onChangeText={setPassword}/><PremiumButton disabled={!password||busy||parentBusy} label="Confirm identity" onPress={()=>void action('ELEVATE')}/><PremiumButton secondary disabled={busy} label="Cancel" onPress={()=>{setElevate(false);setPassword('')}}/></>}
  <PremiumButton secondary disabled={busy||parentBusy} label="Refresh private status" onPress={()=>setRefresh(v=>v+1)}/>
  {data?.state==='RECORDING_VERIFIED'&&<PrivateReplayCertification key={owner+':'+id} id={id} owner={owner} onRefresh={()=>setRefresh(v=>v+1)}/>}
  {notice&&<Text accessibilityLiveRegion="polite" style={s.note}>{notice}</Text>}
  <ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/>
 </View>
}
const base=StyleSheet.create({card:{gap:8,padding:10,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,backgroundColor:'#fff'},heading:{fontSize:14,fontWeight:'800',color:mobileDesign.ink},note:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted},input:{borderWidth:1,borderColor:mobileDesign.border,borderRadius:8,padding:10,color:mobileDesign.ink,minHeight:44}})
