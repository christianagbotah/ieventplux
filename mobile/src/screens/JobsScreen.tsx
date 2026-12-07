import {textSlot} from '../lib/card-slots'
import {useSession} from '../store/session'
import {SelectField} from '../ui/SelectField'
import {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,type PublicJob} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {mobileDesign,PremiumBackdrop,PremiumButton,TileGlyph} from '../ui/PremiumUI'
type Props=NativeStackScreenProps<RootStackParamList,'Jobs'>
function jobType(t:string){return t.toLowerCase().replace(/_/g,' ')}
export default function JobsScreen({navigation,route}:Props){
 const id=route.params?.id,s=useAdaptiveStyles(base),[items,setItems]=useState<PublicJob[]>([]),[detail,setDetail]=useState<PublicJob|null>(null),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0)
 const {fontScale}=useWindowDimensions()
 const titleSlot={height:textSlot(2,20,fontScale)},employerSlot={height:textSlot(1,19,fontScale)},locationSlot={height:textSlot(2,19,fontScale)},actionSlot={height:textSlot(1,18,fontScale)}
 const generation=useRef(0),pageLock=useRef<number|null>(null),[query,setQuery]=useState(''),[appendError,setAppendError]=useState(false)
 function changeQuery(value:string){if(value===query)return;generation.current++;setQuery(value);setItems([]);setCursor(null);setBusy(true);setError('');setAppendError(false)}
 useEffect(()=>{const g=++generation.current,c=new AbortController();setBusy(true);setError('');setAppendError(false);setItems([]);setDetail(null);setCursor(null)
 const load=()=>{const req=id?api.discovery.job(id).then(r=>{if(g===generation.current)setDetail(r.item)}):api.discovery.jobs(undefined,query.trim(),c.signal).then(r=>{if(g===generation.current){setItems(r.items);setCursor(r.nextCursor)}})
 void req.catch(e=>{if(g===generation.current&&!c.signal.aborted)setError(e instanceof Error?e.message:'Unable to load vacancies.')}).finally(()=>{if(g===generation.current&&!c.signal.aborted)setBusy(false)})}
 const timer=setTimeout(load,id?0:250)
 return()=>{generation.current++;c.abort();clearTimeout(timer)}
 },[id,revision,query])
 async function more(){if(!cursor||busy||pageLock.current===generation.current)return;const g=generation.current;pageLock.current=g;setBusy(true);setError('');setAppendError(false);try{const r=await api.discovery.jobs(cursor,query.trim());if(g===generation.current){setItems(old=>Array.from(new Map([...old,...r.items].map(j=>[j.id,j])).values()));setCursor(r.nextCursor)}}catch(e){if(g===generation.current){setError(e instanceof Error?e.message:'Unable to load vacancies.');setAppendError(true)}}finally{if(pageLock.current===g)pageLock.current=null;if(g===generation.current)setBusy(false)}}
 return <ScrollView style={s.screen} contentContainerStyle={s.content}><View style={base.hero}><PremiumBackdrop mode="midnight"/><Text style={base.eyebrow}>iEventPlux Careers</Text><Text style={base.heroTitle}>{id?'Vacancy details':'Jobs & opportunities'}</Text>{!id&&<Text style={base.heroSubtitle}>Find your next opportunity</Text>}</View><Text style={s.copy}>Reviewed listings. Approval is not a guarantee of employment. Never pay to apply or send sensitive documents to an unverified contact.</Text>
 {!id&&<><View style={s.searchRow}><TextInput accessibilityLabel="Search vacancies" value={query} onChangeText={changeQuery} maxLength={80} placeholder="Job, employer or city" placeholderTextColor={s.copy.color} style={s.search}/>{query.length>0&&<PremiumButton secondary label="Clear" onPress={()=>changeQuery('')}/>}</View><PremiumButton secondary label="Post a vacancy" onPress={()=>navigation.navigate('JobStudio')}/></>}
 {error?<View style={s.card}><Text accessibilityRole="alert" style={s.copy}>{error}</Text><PremiumButton secondary label={appendError?"Retry loading more":"Retry"} disabled={busy} onPress={()=>appendError?void more():setRevision(v=>v+1)}/></View>:null}
 {id?detail&&<View style={s.card}><TileGlyph kind="organizer" size={48}/><Text style={s.heading}>{detail.title}</Text><Text style={s.title}>{detail.org.name}</Text><Text style={s.copy}>{detail.city} · {jobType(detail.employmentType)}</Text><Text style={s.copy}>Closes {new Date(detail.closesAt).toLocaleDateString()}</Text><Text style={s.title}>About the role</Text><Text style={s.copy}>{detail.description}</Text><Text style={s.title}>How to apply</Text><Text style={s.copy}>{detail.applicationInstructions}</Text><VacancyReport key={detail.id} id={detail.id} signIn={()=>navigation.navigate('Login')}/></View>:items.map(j=><Pressable key={j.id} accessibilityRole="button" onPress={()=>navigation.push('Jobs',{id:j.id})} style={[s.card,s.row]}><TileGlyph kind="organizer" size={44}/><View style={{flex:1,minWidth:0}}><Text style={[s.title,titleSlot]} numberOfLines={2} ellipsizeMode="tail">{j.title}</Text><Text style={[s.copy,employerSlot]} numberOfLines={1}>{j.org.name}</Text><Text style={[s.copy,locationSlot]} numberOfLines={2}>{j.city} · {jobType(j.employmentType)}</Text><Text style={[s.action,actionSlot]} numberOfLines={1}>View vacancy ›</Text></View></Pressable>)}
 {busy&&<ActivityIndicator color={mobileDesign.emerald}/>}
 {!busy&&!error&&!id&&items.length===0&&<View style={s.card}><Text style={s.copy}>{query.trim()?'No vacancies match your search.':'No published vacancies are available right now.'}</Text></View>}
 {!id&&cursor&&<PremiumButton secondary label="Load more" disabled={busy} onPress={()=>void more()}/>}</ScrollView>
}
const base=StyleSheet.create({hero:{position:'relative',overflow:'hidden',borderRadius:16,padding:16,gap:6,backgroundColor:'#102e36'},eyebrow:{fontSize:12,fontWeight:'700',color:'#99f6e4'},heroTitle:{fontSize:23,fontWeight:'800',color:'#ffffff'},heroSubtitle:{fontSize:14,color:'#ccfbf1'},searchRow:{flexDirection:'row',gap:8,alignItems:'center'},search:{flex:1,minWidth:0,minHeight:44,borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',color:mobileDesign.ink,paddingHorizontal:12,fontSize:14},screen:{flex:1,backgroundColor:'#f5f7fa'},content:{padding:12,gap:8,paddingBottom:24},heading:{fontSize:21,fontWeight:'800',color:mobileDesign.ink},title:{fontSize:15,lineHeight:20,fontWeight:'700',color:mobileDesign.ink},copy:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},card:{padding:12,gap:7,borderRadius:14,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border},row:{flexDirection:'row',alignItems:'flex-start'},action:{fontSize:12,lineHeight:18,fontWeight:'700',color:mobileDesign.emerald}})

function VacancyReport({id,signIn}:{id:string;signIn:()=>void}){
 const {user}=useSession(),s=useAdaptiveStyles(base),[open,setOpen]=useState(false),[reason,setReason]=useState('FRAUD'),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const lock=useRef(false)
 async function submit(){if(lock.current||!user)return;lock.current=true;setBusy(true);setNotice('');try{await api.vacancies.report(id,reason,user.id);setOpen(false);setNotice('Report received for review.')}catch(e){setNotice(e instanceof Error?e.message:'Report failed.')}finally{lock.current=false;setBusy(false)}}
 return <View style={{gap:6}}>{notice?<Text accessibilityLiveRegion="polite" style={s.copy}>{notice}</Text>:null}{open?<><SelectField label="Report reason" value={reason} onChange={setReason} disabled={busy} options={[{value:'FRAUD',label:'Suspected fraud or application fee'},{value:'SPAM',label:'Spam or misleading listing'},{value:'OFFENSIVE',label:'Offensive content'},{value:'OTHER',label:'Other concern'}]}/><PremiumButton secondary label="Cancel" disabled={busy} onPress={()=>setOpen(false)}/><PremiumButton label="Submit report" disabled={busy} onPress={()=>void submit()}/></>:<PremiumButton secondary label="Report vacancy" onPress={()=>user?setOpen(true):signIn()}/>}</View>
}
