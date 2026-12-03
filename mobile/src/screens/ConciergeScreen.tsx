import {useCallback,useRef,useState} from 'react'
import {AppState,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import * as FileSystem from 'expo-file-system'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,SectionHeading,mobileDesign} from '../ui/PremiumUI'
import ChatVoiceRecorder,{type Captured} from '../components/ChatVoiceRecorder'
import {api} from '../api/client'
import type {RootStackParamList} from '../navigation'
import {CONCIERGE_RECORD_SECONDS,validConciergeAudio,validConciergeReply,type ConciergeTurn} from '../lib/native-concierge'
type Props=NativeStackScreenProps<RootStackParamList,'Concierge'>
const remove=async(file:Captured|null)=>{if(file&&FileSystem.cacheDirectory&&file.uri.startsWith(FileSystem.cacheDirectory))await FileSystem.deleteAsync(file.uri,{idempotent:true}).catch(()=>{})}
export default function ConciergeScreen(props:Props){
 const {user,status}=useSession(),s=useAdaptiveStyles(base)
 if(!user||status!=='authenticated')return <View style={s.content}><SectionHeading title="Event concierge"/><Text style={s.body}>Sign in to use the concierge. You can browse and plan public events without signing in.</Text><PremiumButton label="Sign in" onPress={()=>props.navigation.navigate('Login')}/><PremiumButton secondary label="Plan events" onPress={()=>props.navigation.navigate('EventPlanner')}/></View>
 return <Concierge key={user.id} owner={user.id} navigation={props.navigation}/>
}
function Concierge({owner,navigation}:{owner:string;navigation:Props['navigation']}){
 const s=useAdaptiveStyles(base),active=useRef(false),request=useRef<AbortController|null>(null),fileRef=useRef<Captured|null>(null),conversation=useRef<string|null>(null)
 const [available,setAvailable]=useState<boolean|null>(null),[voice,setVoice]=useState(false),[draft,setDraft]=useState(''),[turns,setTurns]=useState<ConciergeTurn[]>([]),[file,setFile]=useState<Captured|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[recordKey,setRecordKey]=useState(0)
 const discard=useCallback(()=>{const f=fileRef.current;fileRef.current=null;setFile(null);void remove(f)},[])
 const cancel=useCallback(()=>{request.current?.abort();request.current=null;setBusy(false);setRecordKey(k=>k+1);discard()},[discard])
 const check=useCallback(async()=>{
  request.current?.abort();const c=new AbortController();request.current=c;setAvailable(null);setVoice(false);setError('')
  try{const result=await api.concierge.status(c.signal);if(active.current&&!c.signal.aborted){setAvailable(result.available===true||result.catalogueChat===true);setVoice(result.available===true&&result.voiceAvailable===true)}}
  catch{if(active.current&&!c.signal.aborted){setAvailable(false);setError('Concierge availability could not be checked.')}}
  finally{if(request.current===c)request.current=null}
 },[])
 useFocusEffect(useCallback(()=>{
  active.current=true;setTurns([]);setDraft('');setFile(null);setBusy(false);conversation.current=null;void check()
  const sub=AppState.addEventListener('change',state=>{if(state!=='active'){cancel();setTurns([]);setDraft('');conversation.current=null;setAvailable(null);setVoice(false)}else if(active.current)void check()})
  return()=>{active.current=false;sub.remove();request.current?.abort();request.current=null;const f=fileRef.current;fileRef.current=null;void remove(f)}
 },[check,cancel]))
 const send=async(recorded:boolean)=>{
  if(available!==true||request.current||!active.current||AppState.currentState!=='active')return
  const text=draft.trim(),captured=recorded?fileRef.current:null
  if(recorded?(!voice||!captured||!validConciergeAudio(captured,FileSystem.cacheDirectory)):text.length<2)return
  const c=new AbortController();request.current=c;setBusy(true);setError('')
  // Never keep a file for automatic retry after an ambiguous network outcome.
  if(captured){fileRef.current=null;setFile(null)}
  else setDraft('')
  const timer=setTimeout(()=>c.abort(),45000)
  try{
   let response:unknown
   if(captured){
    const form=new FormData()
    form.append('expectedUserId',owner)
    if(conversation.current)form.append('conversationId',conversation.current)
    form.append('audio',{uri:captured.uri,name:'concierge.m4a',type:'audio/mp4'} as unknown as Blob)
    response=await api.concierge.voice(form,c.signal)
   }else response=await api.concierge.chat(owner,text,conversation.current,c.signal)
   if(!active.current||c.signal.aborted||request.current!==c)return
   if(!validConciergeReply(response,recorded))throw Error('Reply could not be verified.')
   if(response.conversationId)conversation.current=response.conversationId
   const userText=recorded?response.transcript??'':text
   setTurns(old=>[...old,...(userText?[{role:'user' as const,text:userText}]:[]),...(response.reply?[{role:'assistant' as const,text:response.reply,source:response.source}]:[])].slice(-40))
   if(response.note||response.ttsNote)setError(response.note||response.ttsNote||'')
  }catch(e){if(active.current&&request.current===c)setError(c.signal.aborted?'Request stopped or timed out. It may already have reached the server.':e instanceof Error?e.message:'Concierge unavailable.')}
  finally{clearTimeout(timer);await remove(captured);if(request.current===c){request.current=null;if(active.current)setBusy(false)}}
 }
 return <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <SectionHeading title="Event concierge" subtitle="Ask about public events. Verify suggestions and availability before booking."/>
  {available===null?<Text style={s.body}>Checking availability…</Text>:available===false?<View style={s.card}><Text style={s.heading}>Concierge unavailable</Text><Text style={s.body}>The catalogue planner remains available without the model provider.</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}><PremiumButton label="Plan events" onPress={()=>navigation.navigate('EventPlanner')}/><PremiumButton secondary label="Check again" onPress={()=>void check()}/></View></View>:<>
  <View style={s.card}><Text style={s.body}>{voice?'Messages and voice transcripts may be stored with your conversation. Only record when you choose to, and avoid sharing sensitive information. Voice replies currently display as text.':'Catalogue text chat is available. Voice is unavailable. Messages may be stored; avoid sharing sensitive information.'}</Text></View>
  {turns.map((turn,i)=><View key={i} style={s.card}><Text style={s.heading}>{turn.role==='user'?'You':turn.source==='CATALOGUE'?'Catalogue / local guidance':'Concierge'}</Text><Text selectable style={s.body}>{turn.text}</Text></View>)}
  <View style={s.card}>
   <TextInput accessibilityLabel="Ask the concierge" editable={!busy&&!file} value={draft} onChangeText={setDraft} maxLength={1000} multiline placeholder="Ask about an upcoming event…" placeholderTextColor={s.body.color} style={s.input}/>
   <PremiumButton label={busy?'Processing…':'Send message'} disabled={busy||!!file||draft.trim().length<2} onPress={()=>void send(false)}/>
   {voice&&!file&&!busy&&<ChatVoiceRecorder key={recordKey} disabled={!!draft.trim()} maxSeconds={CONCIERGE_RECORD_SECONDS} onError={setError} onFile={f=>{if(!active.current||AppState.currentState!=='active'||!validConciergeAudio(f,FileSystem.cacheDirectory)){void remove(f);return}fileRef.current=f;setFile(f);setError('')}}/>}
   {file&&<><Text style={s.body}>Recording ready · {Math.ceil(file.size/1024)} KB. It will only be uploaded when you send it.</Text><PremiumButton label="Send recording" disabled={busy} onPress={()=>void send(true)}/><PremiumButton secondary label="Discard recording" onPress={discard}/></>}
   {busy&&<PremiumButton secondary label="Stop waiting" onPress={()=>{cancel();setError('Stopped locally. Data already sent cannot be recalled.')}}/>}
  </View></>}
  {!!error&&<Text accessibilityRole="alert" style={s.body}>{error}</Text>}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24,gap:8},card:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,padding:10,gap:8},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},input:{minHeight:76,maxHeight:160,borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,padding:10,color:mobileDesign.ink,fontSize:14,textAlignVertical:'top'}})
