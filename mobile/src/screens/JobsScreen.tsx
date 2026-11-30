import {useSession} from '../store/session'
import {SelectField} from '../ui/SelectField'
import {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,type PublicJob} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {mobileDesign,PremiumButton,TileGlyph} from '../ui/PremiumUI'
type Props=NativeStackScreenProps<RootStackParamList,'Jobs'>
function jobType(t:string){return t.toLowerCase().replace(/_/g,' ')}
export default function JobsScreen({navigation,route}:Props){
 const id=route.params?.id,s=useAdaptiveStyles(base),[items,setItems]=useState<PublicJob[]>([]),[detail,setDetail]=useState<PublicJob|null>(null),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0)
 const generation=useRef(0)
 useEffect(()=>{const g=++generation.current;setBusy(true);setError('');setItems([]);setDetail(null);setCursor(null)
 const req=id?api.discovery.job(id).then(r=>{if(g===generation.current)setDetail(r.item)}):api.discovery.jobs().then(r=>{if(g===generation.current){setItems(r.items);setCursor(r.nextCursor)}})
 void req.catch(e=>{if(g===generation.current)setError(e instanceof Error?e.message:'Unable to load vacancies.')}).finally(()=>{if(g===generation.current)setBusy(false)})
 return()=>{generation.current++}
 },[id,revision])
 async function more(){if(!cursor||busy)return;const g=generation.current;setBusy(true);setError('');try{const r=await api.discovery.jobs(cursor);if(g===generation.current){setItems(old=>Array.from(new Map([...old,...r.items].map(j=>[j.id,j])).values()));setCursor(r.nextCursor)}}catch(e){if(g===generation.current)setError(e instanceof Error?e.message:'Unable to load vacancies.')}finally{if(g===generation.current)setBusy(false)}}
 return <ScrollView style={s.screen} contentContainerStyle={s.content}><Text style={s.heading}>{id?'Vacancy details':'Find your next opportunity'}</Text><Text style={s.copy}>Reviewed listings. Approval is not a guarantee of employment. Never pay to apply or send sensitive documents to an unverified contact.</Text>
 {!id&&<PremiumButton secondary label="Post a vacancy" onPress={()=>navigation.navigate('JobStudio')}/>}
 {error?<View style={s.card}><Text accessibilityRole="alert" style={s.copy}>{error}</Text><PremiumButton secondary label="Retry" onPress={()=>setRevision(v=>v+1)}/></View>:null}
 {id?detail&&<View style={s.card}><TileGlyph kind="organizer" size={48}/><Text style={s.heading}>{detail.title}</Text><Text style={s.title}>{detail.org.name}</Text><Text style={s.copy}>{detail.city} · {jobType(detail.employmentType)}</Text><Text style={s.copy}>Closes {new Date(detail.closesAt).toLocaleDateString()}</Text><Text style={s.title}>About the role</Text><Text style={s.copy}>{detail.description}</Text><Text style={s.title}>How to apply</Text><Text style={s.copy}>{detail.applicationInstructions}</Text><VacancyReport key={detail.id} id={detail.id} signIn={()=>navigation.navigate('Login')}/></View>:items.map(j=><Pressable key={j.id} accessibilityRole="button" onPress={()=>navigation.push('Jobs',{id:j.id})} style={[s.card,s.row]}><TileGlyph kind="organizer" size={44}/><View style={{flex:1,minWidth:0}}><Text style={s.title}>{j.title}</Text><Text style={s.copy}>{j.org.name}</Text><Text style={s.copy}>{j.city} · {jobType(j.employmentType)}</Text><Text style={s.action}>View vacancy ›</Text></View></Pressable>)}
 {busy&&<ActivityIndicator color={mobileDesign.emerald}/>}
 {!busy&&!error&&!id&&items.length===0&&<View style={s.card}><Text style={s.copy}>No published vacancies are available right now.</Text></View>}
 {!id&&cursor&&<PremiumButton secondary label="Load more" disabled={busy} onPress={()=>void more()}/>}</ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:'#f5f7fa'},content:{padding:14,gap:10,paddingBottom:24},heading:{fontSize:21,fontWeight:'800',color:mobileDesign.ink},title:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},copy:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},card:{padding:12,gap:7,borderRadius:14,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border},row:{flexDirection:'row',alignItems:'flex-start'},action:{fontSize:12,fontWeight:'700',color:mobileDesign.emerald}})

function VacancyReport({id,signIn}:{id:string;signIn:()=>void}){
 const {user}=useSession(),s=useAdaptiveStyles(base),[open,setOpen]=useState(false),[reason,setReason]=useState('FRAUD'),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const lock=useRef(false)
 async function submit(){if(lock.current)return;lock.current=true;setBusy(true);setNotice('');try{await api.vacancies.report(id,reason);setOpen(false);setNotice('Report received for review.')}catch(e){setNotice(e instanceof Error?e.message:'Report failed.')}finally{lock.current=false;setBusy(false)}}
 return <View style={{gap:6}}>{notice?<Text accessibilityLiveRegion="polite" style={s.copy}>{notice}</Text>:null}{open?<><SelectField label="Report reason" value={reason} onChange={setReason} disabled={busy} options={[{value:'FRAUD',label:'Suspected fraud or application fee'},{value:'SPAM',label:'Spam or misleading listing'},{value:'OFFENSIVE',label:'Offensive content'},{value:'OTHER',label:'Other concern'}]}/><PremiumButton secondary label="Cancel" disabled={busy} onPress={()=>setOpen(false)}/><PremiumButton label="Submit report" disabled={busy} onPress={()=>void submit()}/></>:<PremiumButton secondary label="Report vacancy" onPress={()=>user?setOpen(true):signIn()}/>}</View>
}
