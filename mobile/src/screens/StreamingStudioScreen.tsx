import {useCallback,useRef,useState} from 'react'
import {Alert,ScrollView,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {api} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,SectionHeading,mobileDesign} from '../ui/PremiumUI'
import {parseStudioRows,stopAcknowledgement,stopLabel,type StudioRow} from '../lib/streaming-studio'
type Props=NativeStackScreenProps<RootStackParamList,'StreamingStudio'>
export default function StreamingStudioScreen({route,navigation}:Props){
 const {user,status}=useSession(),s=useAdaptiveStyles(base)
 if(!user||status!=='authenticated')return <View style={s.content}><Text style={s.body}>Sign in through your organizer workspace.</Text><PremiumButton label="Organizer workspace" onPress={()=>navigation.navigate('OrganizerStudio')}/></View>
 return <Studio key={user.id+':'+route.params.orgId} owner={user.id} orgId={route.params.orgId}/>
}
function Studio({owner,orgId}:{owner:string;orgId:string}){
 const s=useAdaptiveStyles(base),active=useRef(false),revision=useRef(0),request=useRef<AbortController|null>(null),mutation=useRef<AbortController|null>(null),lock=useRef(false)
 const [rows,setRows]=useState<StudioRow[]|null>(null),[busy,setBusy]=useState(false),[stopping,setStopping]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(async()=>{
  if(!active.current)return
  request.current?.abort();const c=new AbortController(),rev=++revision.current;request.current=c;setBusy(true);setRows(null);setError('')
  try{const result=parseStudioRows(await api.organizer.streamingStudio(orgId,owner,c.signal));if(active.current&&rev===revision.current&&!c.signal.aborted)setRows(result)}
  catch(e){if(active.current&&rev===revision.current&&!c.signal.aborted)setError(e instanceof Error?e.message:'Streaming status unavailable.')}
  finally{if(request.current===c){request.current=null;if(active.current)setBusy(false)}}
 },[owner,orgId])
 useFocusEffect(useCallback(()=>{active.current=true;setStopping(false);setNotice('');void load();return()=>{active.current=false;revision.current++;request.current?.abort();request.current=null;mutation.current?.abort();mutation.current=null;lock.current=false}},[load]))
 const requestStop=async(id:string,rev:number)=>{
  if(!active.current||lock.current||rev!==revision.current||!rows?.some(r=>r.id===id&&r.canRequestStop))return
  lock.current=true;setStopping(true);setNotice('');setError('')
  const c=new AbortController();mutation.current=c
  try{
   const state=stopAcknowledgement(await api.organizer.requestStreamStop(id,owner,c.signal))
   if(!active.current||c.signal.aborted||mutation.current!==c)return
   setRows(v=>v?.map(r=>r.id===id?{...r,stopState:state,canRequestStop:false}:r)??null)
   setNotice(state==='STOPPED'?'Provider disconnection verified.':'Stop request recorded. Awaiting provider verification.')
   await load()
  }catch(e){if(active.current&&!c.signal.aborted&&mutation.current===c){setRows(null);setError(e instanceof Error?e.message:'Stop request not confirmed. Refresh status.')}}finally{if(mutation.current===c){mutation.current=null;lock.current=false;if(active.current)setStopping(false)}}
 }
 const confirmStop=(row:StudioRow)=>{
  const rev=revision.current
  Alert.alert('Request provider shutdown?', 'Shutdown is only confirmed after independent provider verification. Usage reservations remain held.',[{text:'Cancel',style:'cancel'},{text:'Request stop',style:'destructive',onPress:()=>void requestStop(row.id,rev)}])
 }
 return <ScrollView style={s.screen} contentContainerStyle={s.content}>
  <SectionHeading title="Streaming Studio" subtitle="Private broadcast and provider shutdown status."/>
  <View style={s.card}><Text style={s.body}>Manage shutdown requests for provider inputs. Real video publishing and playback are not certified. A pending request does not mean the stream has disconnected.</Text><PremiumButton secondary label={busy?'Refreshing…':'Refresh status'} disabled={busy||stopping} onPress={()=>void load()}/></View>
  {!!notice&&<Text accessibilityRole="alert" style={s.body}>{notice}</Text>}
  {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  {rows&&rows.length===0&&<View style={s.card}><Text style={s.body}>No broadcasts available for this organization.</Text></View>}
  {rows?.map(row=><View key={row.id} style={s.card}><Text style={s.heading}>{row.title}</Text><Text style={s.body}>{row.event.title} · {row.status}</Text><Text style={s.body}>{stopLabel(row)}</Text>{row.canRequestStop&&<PremiumButton secondary label={stopping?'Submitting…':'Request stop'} disabled={busy||stopping} onPress={()=>confirmStop(row)}/>}</View>)}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24,gap:8},card:{padding:12,gap:8,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:14},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},error:{fontSize:13,lineHeight:19,color:'#dc2626'}})
