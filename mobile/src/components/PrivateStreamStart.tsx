import {useCallback,useRef,useState} from 'react'
import {AppState,StyleSheet,Text,TextInput,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api,ApiClientError} from '../api/client'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import {ActionDialog,type ActionPrompt} from './ActionDialog'
import {privateStartStatus,privateStartNotice,privateStartLabel,type PrivateStartStatus} from '../lib/private-stream-start'

export function PrivateStreamStart({id,owner,busy:parentBusy}:{id:string;owner:string;busy:boolean}){
 const s=useAdaptiveStyles(base),{user}=useSession()
 const [data,setData]=useState<PrivateStartStatus|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[elevate,setElevate]=useState(false),[password,setPassword]=useState(''),[refresh,setRefresh]=useState(0),[prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const lock=useRef(false),revision=useRef(0),active=useRef(false)
 useFocusEffect(useCallback(()=>{
  let alive=true
  const read=()=>{
   active.current=AppState.currentState==='active'
   const rev=++revision.current
   setPassword('');setElevate(false);setPrompt(null);setData(null)
   if(active.current)void api.organizer.privateStreamStartStatus(id,owner).then(raw=>{if(alive&&active.current&&revision.current===rev)setData(privateStartStatus(raw))}).catch(()=>{})
  }
  read();const sub=AppState.addEventListener('change',read)
  return()=>{alive=false;active.current=false;revision.current++;sub.remove();setPassword('');setPrompt(null);setData(null)}
 },[id,owner,refresh]))
 const action=async(kind:'START'|'ELEVATE')=>{
  if(lock.current||parentBusy||!active.current||AppState.currentState!=='active'||user?.id!==owner||!data?.canStart)return
  lock.current=true;setBusy(true);setNotice('');setPrompt(null);const rev=revision.current
  const current=()=>active.current&&revision.current===rev&&AppState.currentState==='active'
  try{
   if(kind==='ELEVATE'){
    const result=await api.organizer.confirmPrivateStreamIdentity(password,owner)
    if(result.elevated!==true)throw Error('Identity not confirmed.')
    if(current()){setElevate(false);setNotice('Identity confirmed. Select Start private test again.')}
   }else{
    const raw=await api.organizer.privateStreamStart(id,owner)
    if(current()){setNotice(privateStartNotice(raw));setData(null);setRefresh(v=>v+1)}
   }
  }catch(e){if(current()){if(e instanceof ApiClientError&&e.code==='ELEVATION_REQUIRED'){setElevate(true);setNotice('Confirm your current password first.')}else{setNotice('Action not confirmed. Refresh status before another start.');if(kind==='START'){setData(null);setRefresh(v=>v+1)}}}}
  finally{setPassword('');lock.current=false;if(active.current)setBusy(false)}
 }
 if(!data&&!notice)return null
 return <View style={s.card}>
  <Text accessibilityRole="header" style={s.heading}>Private encoder certification</Text>
  <Text style={s.note}>Operator-selected test only. Not a public broadcast or proof of video delivery.</Text>
  {data&&<Text accessibilityLiveRegion="polite" style={s.note}>{privateStartLabel(data.state)}{data.deadline?' · Local shutdown deadline '+new Date(data.deadline).toLocaleTimeString():''}</Text>}
  {data?.canStart&&!elevate&&<PremiumButton disabled={busy||parentBusy} label="Start private test" onPress={()=>setPrompt({title:'Enable private test input?',description:'Three-minute local test window. Provider charges and delayed shutdown are possible. Public viewing is disabled. An operator must verify disconnection.',confirmLabel:'Start private test',onConfirm:()=>void action('START')})}/>}
  {data?.canStart&&elevate&&<><Text style={s.note}>Current password</Text><TextInput accessibilityLabel="Current password" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" style={s.input} value={password} onChangeText={setPassword}/><PremiumButton disabled={!password||busy||parentBusy} label="Confirm identity" onPress={()=>void action('ELEVATE')}/><PremiumButton secondary disabled={busy} label="Cancel" onPress={()=>{setElevate(false);setPassword('')}}/></>}
  <PremiumButton secondary disabled={busy||parentBusy} label="Refresh private status" onPress={()=>setRefresh(v=>v+1)}/>
  {notice&&<Text accessibilityLiveRegion="polite" style={s.note}>{notice}</Text>}
  <ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/>
 </View>
}
const base=StyleSheet.create({card:{gap:8,padding:10,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,backgroundColor:'#fff'},heading:{fontSize:14,fontWeight:'800',color:mobileDesign.ink},note:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted},input:{borderWidth:1,borderColor:mobileDesign.border,borderRadius:8,padding:10,color:mobileDesign.ink,minHeight:44}})
