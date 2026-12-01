import {useCallback,useRef,useState} from 'react'
import {AppState,Pressable,ScrollView,View,Text,TextInput,Switch,StyleSheet} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import * as FileSystem from 'expo-file-system'
import {validCreatorVideo,canSubmitNativeCreator,acceptedCreatorClip,type CreatorVideo} from '../lib/creator-intake'
import {api} from '../api/client'
import {creatorReviewLabel,type CreatorReview} from '../lib/creator-review'

type Props=NativeStackScreenProps<RootStackParamList,'CreatorReview'>
export default function CreatorReviewScreen({route,navigation}:Props){
 const {user,status}=useSession(),styles=useAdaptiveStyles(baseStyles)
 if(!user||status!=='authenticated')return <View style={styles.content}><Text style={styles.body}>Sign in through your organizer workspace to see creator media.</Text><PremiumButton label="Organizer workspace" onPress={()=>navigation.navigate('OrganizerStudio')}/></View>
 return <Review key={user.id+':'+route.params.orgId} owner={user.id} orgId={route.params.orgId}/>
}
const remove=async(file:CreatorVideo|null)=>{if(file&&FileSystem.cacheDirectory&&file.uri.startsWith(FileSystem.cacheDirectory))await FileSystem.deleteAsync(file.uri,{idempotent:true}).catch(()=>{})}
function Review({owner,orgId}:{owner:string;orgId:string}){
 const styles=useAdaptiveStyles(baseStyles),revision=useRef(0),active=useRef(false)
 const [data,setData]=useState<CreatorReview|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [eventId,setEventId]=useState(''),[file,setFile]=useState<CreatorVideo|null>(null),[caption,setCaption]=useState(''),[rights,setRights]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false)
 const read=useRef<AbortController|null>(null),upload=useRef<AbortController|null>(null),picked=useRef<CreatorVideo|null>(null),picker=useRef(false)
 const clearConsent=()=>{setRights(false);setConsent(false)}
 const discard=useCallback(()=>{const f=picked.current;picked.current=null;setFile(null);setRights(false);setConsent(false);void remove(f)},[])
 const load=useCallback(async()=>{
  if(!active.current||upload.current)return
  read.current?.abort();const controller=new AbortController();read.current=controller
  const rev=++revision.current;setLoading(true);setData(null);setError('')
  try{const result=await api.organizer.creatorReview(orgId,owner,controller.signal);if(active.current&&rev===revision.current&&!controller.signal.aborted){setData(result);setEventId(prev=>result.events.some(e=>e.id===prev)?prev:'');setRights(false);setConsent(false);if(!result.enabled)discard()}}
  catch(e){if(active.current&&rev===revision.current&&!controller.signal.aborted){setError(e instanceof Error?e.message:'Creator review unavailable.');discard()}}
  finally{if(read.current===controller){read.current=null;if(active.current)setLoading(false)}}
 },[owner,orgId,discard])
 useFocusEffect(useCallback(()=>{
  active.current=true;setBusy(false);setFile(null);setRights(false);setConsent(false);void load()
  const sub=AppState.addEventListener('change',state=>{if(state!=='active'&&upload.current){upload.current.abort();setNotice('Submission confirmation unavailable. Check the review queue before trying again.')}})
  return()=>{active.current=false;revision.current++;read.current?.abort();read.current=null;upload.current?.abort();upload.current=null;sub.remove();const f=picked.current;picked.current=null;void remove(f)}
 },[load]))
 const choose=async()=>{
  if(!data?.enabled||loading||busy||picker.current||!active.current)return
  picker.current=true;const rev=revision.current;setError('');setNotice('')
  try{
   const documentPicker=await import('expo-document-picker')
   const result=await documentPicker.getDocumentAsync({type:['video/mp4','video/webm'],multiple:false,copyToCacheDirectory:true})
   if(result.canceled)return
   const a=result.assets[0]
   if(!a)return
   const candidate={uri:a.uri,name:a.name,mimeType:a.mimeType??'',size:a.size??0}
   if(!active.current||rev!==revision.current||!validCreatorVideo(candidate,data.maxBytes,FileSystem.cacheDirectory)){await remove(candidate);if(active.current&&rev===revision.current)setError('Choose a supported MP4 or WebM video within the stated size limit.');return}
   discard();picked.current=candidate;setFile(candidate);clearConsent()
  }catch{if(active.current&&rev===revision.current)setError('Video selection unavailable.')}
  finally{picker.current=false}
 }
 const submit=async()=>{
  if(!active.current||loading||upload.current||!canSubmitNativeCreator(data,eventId,picked.current,rights,consent,busy,FileSystem.cacheDirectory))return
  const f=picked.current!;picked.current=null;setFile(null);clearConsent()
  const c=new AbortController();upload.current=c;setBusy(true);setError('');setNotice('')
  const timer=setTimeout(()=>c.abort(),90000)
  try{
   const form=new FormData()
   form.append('file',{uri:f.uri,name:f.mimeType==='video/mp4'?'clip.mp4':'clip.webm',type:f.mimeType} as unknown as Blob)
   for(const [key,value] of Object.entries({kind:'CLIP',expectedUserId:owner,eventId,orgId,caption:caption.trim(),rightsConfirmed:'true',consentConfirmed:'true'}))form.append(key,value)
   const result=await api.organizer.submitCreatorClip(form,c.signal)
   if(!active.current||upload.current!==c)return
   if(c.signal.aborted){setNotice('Submission confirmation unavailable. Check the review queue before trying again.');return}
   if(!acceptedCreatorClip(result,eventId))throw Error('Review receipt could not be confirmed.')
   setNotice('Clip submitted privately for review. It is not published or playable.');setCaption('')
  }catch(e){if(active.current&&upload.current===c)setNotice('Submission could not be confirmed. Refresh the queue before submitting again. '+(e instanceof Error?e.message:''))}
  finally{clearTimeout(timer);await remove(f);if(upload.current===c){upload.current=null;if(active.current){setBusy(false);void load()}}}
 }
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
  <Text style={styles.title}>Creator media</Text><Text style={styles.body}>Private review status for this organization. Ready media may still be restricted by event visibility. Uploads are only available when private video intake is enabled.</Text>
  <PremiumButton label={loading?'Refreshing…':'Refresh review status'} secondary disabled={loading||busy} onPress={()=>void load()}/>
  {!!error&&<Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
  {loading&&<Text style={styles.body}>Loading private review queue…</Text>}
  {data&&<><View style={styles.metrics}>{[{label:'Submitted',value:data.counts.total},{label:'Pending',value:data.counts.pending},{label:'Ready',value:data.counts.ready}].map(item=><View key={item.label} style={styles.metric}><Text style={styles.number}>{item.value.toLocaleString('en-US')}</Text><Text style={styles.body}>{item.label}</Text></View>)}</View>
  <View style={styles.card}><Text style={styles.heading}>{data.enabled?'Private video intake pilot available':'Video intake disabled'}</Text><Text style={styles.body}>{data.counts.pending} of {data.maxPending} review slots used. No pending clip is public simply because it was submitted.</Text></View>
  {!!notice&&<Text accessibilityLiveRegion="polite" style={styles.body}>{notice}</Text>}
  {data.enabled&&<View style={styles.card}>
   <Text style={styles.heading}>Submit event video privately</Text><Text style={styles.body}>Choose an event, then a video. MP4 or WebM · up to {Math.floor(data.maxBytes/1048576)} MB. No automatic publication or playback.</Text>
   <View style={styles.metrics}>{data.events.map(e=><Pressable key={e.id} accessibilityRole="button" accessibilityState={{selected:eventId===e.id}} disabled={busy} style={[styles.eventChoice,eventId===e.id&&styles.selected]} onPress={()=>{setEventId(e.id);clearConsent()}}><Text style={styles.heading}>{e.title}</Text><Text style={styles.body}>{e.status} · {e.visibility}</Text></Pressable>)}</View>
   <PremiumButton secondary label={file?'Replace video':'Choose video'} disabled={busy||loading||!eventId||data.counts.pending>=data.maxPending} onPress={()=>void choose()}/>
   {file&&<><Text style={styles.body}>{file.name} · {(file.size/1048576).toFixed(2)} MB</Text><PremiumButton secondary label="Remove video" disabled={busy} onPress={discard}/></>}
   <TextInput accessibilityLabel="Video caption" value={caption} onChangeText={setCaption} maxLength={200} editable={!busy} placeholder="Optional caption" placeholderTextColor={styles.body.color} multiline style={styles.input}/>
   <View style={styles.toggle}><Text style={[styles.body,{flex:1}]}>I own this video or have permission to publish its footage and soundtrack.</Text><Switch accessibilityLabel="Confirm video rights" value={rights} disabled={busy||!file} onValueChange={setRights}/></View>
   <View style={styles.toggle}><Text style={[styles.body,{flex:1}]}>I have the necessary permission from people featured, including minors where applicable.</Text><Switch accessibilityLabel="Confirm participant consent" value={consent} disabled={busy||!file} onValueChange={setConsent}/></View>
   <PremiumButton label={busy?'Submitting…':'Submit for review'} disabled={loading||!canSubmitNativeCreator(data,eventId,file,rights,consent,busy,FileSystem.cacheDirectory)} onPress={()=>void submit()}/>
   {busy&&<PremiumButton secondary label="Stop waiting" onPress={()=>{upload.current?.abort();setNotice('Stopped waiting. Check the review queue before submitting again.')}}/>}
   <Text style={styles.body}>If a submission is interrupted, check the review queue before retrying. Stopping locally cannot recall uploaded data.</Text>
  </View>}
  <Text style={styles.heading}>Recent submissions ({data.clips.length})</Text>
  {!data.clips.length&&<Text style={styles.body}>No event clips submitted yet.</Text>}
  {data.clips.map(clip=><View key={clip.id} style={styles.card}><Text style={styles.heading}>{clip.caption||clip.event?.title||'Event clip'}</Text><Text style={styles.body}>{creatorReviewLabel(clip.status)}</Text><Text style={styles.body}>{clip.event?.title??'Event unavailable'} · {new Date(clip.createdAt).toLocaleDateString('en-GH')}</Text></View>)}</>}
 </ScrollView>
}
const baseStyles=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:14,gap:10,paddingBottom:24},title:{fontSize:20,fontWeight:'700',color:mobileDesign.ink},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},metrics:{flexDirection:'row',gap:8,flexWrap:'wrap'},metric:{flexGrow:1,minWidth:90,padding:12,gap:4,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',borderRadius:14},number:{fontSize:22,fontWeight:'800',color:mobileDesign.ink},card:{padding:12,gap:6,borderRadius:14,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff'},eventChoice:{padding:10,gap:4,borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,minHeight:44},selected:{borderColor:'#12836c',borderWidth:2},input:{borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,padding:10,minHeight:60,color:mobileDesign.ink},toggle:{flexDirection:'row',alignItems:'center',gap:8}})
