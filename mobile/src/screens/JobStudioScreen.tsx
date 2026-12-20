import {DateField} from '../ui/DateField'
import {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,ScrollView,Text,View} from 'react-native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import {api,type OwnedJob} from '../api/client'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {StudioField,studioStyles} from '../ui/StudioForm'
import {SelectField} from '../ui/SelectField'
import {PremiumButton,LabelPill,PremiumBackdrop} from '../ui/PremiumUI'
import {vacancyDeadline} from '../lib/vacancy-date'
import {nextOrderCursor} from '../lib/order-history'
type Props=NativeStackScreenProps<RootStackParamList,'JobStudio'>
const types=['FULL_TIME','PART_TIME','CONTRACT','INTERNSHIP','TEMPORARY'].map(value=>({value,label:value.toLowerCase().replace(/_/g,' ')}))
export default function JobStudioScreen({navigation}:Props){
 const {user,status,memberships}=useSession(),s=useAdaptiveStyles(studioStyles)
 if(status==='restoring')return <View style={s.screen}><ActivityIndicator/></View>
 if(status!=='authenticated'||!user)return <View style={[s.screen,s.content]}><Text style={s.title}>Sign in to post vacancies</Text><PremiumButton label="Sign in" onPress={()=>navigation.navigate('Login',{returnTo:'JobStudio'})}/></View>
 return <EmployerForm key={user.id} owner={user.id} verified={Boolean(user.emailVerifiedAt)} orgs={memberships.filter(m=>m.role==='OWNER'&&m.orgStatus==='ACTIVE').map(m=>({value:m.orgId,label:m.orgName}))}/>
}
function EmployerForm({verified,orgs,owner}:{owner:string;verified:boolean;orgs:{value:string;label:string}[]}){
 const s=useAdaptiveStyles(studioStyles),[items,setItems]=useState<OwnedJob[]>([]),[orgId,setOrg]=useState(''),[title,setTitle]=useState(''),[city,setCity]=useState(''),[type,setType]=useState('FULL_TIME'),[description,setDescription]=useState(''),[instructions,setInstructions]=useState(''),[deadline,setDeadline]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[readFailed,setReadFailed]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[withdraw,setWithdraw]=useState<string|null>(null),[revision,setRevision]=useState(0)
 const [pages,setPages]=useState<string[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null)
 const locked=useRef(false),mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 useEffect(()=>{const c=new AbortController(),before=pages.at(-1)??null;setLoading(true);setReadFailed(false);setError('');setItems([]);setNextCursor(null);setWithdraw(null);void api.vacancies.mine(c.signal,owner,before).then(r=>{if(!c.signal.aborted){const next=nextOrderCursor(r,before);setItems(r.items);setNextCursor(next)}}).catch(e=>{if(!c.signal.aborted){setReadFailed(true);setError(e instanceof Error?e.message:'Could not load vacancies.')}}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[revision,pages,owner])
 async function submit(){
  if(locked.current||loading||readFailed||!verified||!orgs.some(o=>o.value===orgId))return
  const closesAt=vacancyDeadline(deadline)
  if(!closesAt||title.trim().length<3||city.trim().length<2||description.trim().length<30||instructions.trim().length<10){setError('Complete the vacancy details and choose a closing date within 90 days.');return}
  locked.current=true;setBusy(true);setError('');setNotice('')
  try{const r=await api.vacancies.submit({orgId,title:title.trim(),city:city.trim(),employmentType:type,description:description.trim(),applicationInstructions:instructions.trim(),closesAt},owner);if(!mounted.current)return;if(!r.item?.id)throw Error('Submission not confirmed.');setPages([]);setTitle('');setDescription('');setInstructions('');setNotice('Submitted for independent review. Not public yet.')}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Submission failed.')}finally{locked.current=false;if(mounted.current)setBusy(false)}
 }
 async function remove(id:string){
  if(locked.current||loading||readFailed||!items.some(j=>j.id===id))return;locked.current=true;setBusy(true);setError('');setNotice('')
  try{const r=await api.vacancies.withdraw(id,owner);if(mounted.current){setItems(old=>old.map(j=>j.id===id?r.item:j));setWithdraw(null);setNotice('Vacancy withdrawn.')}}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Withdrawal failed.')}finally{locked.current=false;if(mounted.current)setBusy(false)}
 }
 return <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><View style={s.hero}><PremiumBackdrop mode="midnight"/><Text style={s.heading}>Vacancy studio</Text><Text style={s.sub}>All vacancies require review. Never charge applicants.</Text></View>
 {error?<View style={s.card}><Text accessibilityRole="alert" style={s.muted}>{error}</Text><PremiumButton label="Refresh submissions" secondary disabled={busy} onPress={()=>setRevision(v=>v+1)}/></View>:null}
 {notice?<Text accessibilityLiveRegion="polite" style={s.title}>{notice}</Text>:null}
 {verified&&orgs.length>0?<View style={s.card}><Text style={s.title}>Post a vacancy</Text><SelectField label="Organization" value={orgId} options={orgs} onChange={setOrg} disabled={busy}/><StudioField label="Job title" value={title} onChangeText={setTitle} maxLength={100} editable={!busy}/><StudioField label="City" value={city} onChangeText={setCity} maxLength={80} editable={!busy}/><SelectField label="Employment type" value={type} options={types} onChange={setType} disabled={busy}/><StudioField label="Description" value={description} onChangeText={setDescription} multiline maxLength={3000} editable={!busy}/><StudioField label="Public application instructions" value={instructions} onChangeText={setInstructions} multiline maxLength={600} editable={!busy} hint="Do not include applicant personal data or application fees."/><DateField label="Closing date" value={deadline} onChange={setDeadline} disabled={busy} minYear={2024} maxYear={2100} hint="Closes at 23:59 Ghana time."/><PremiumButton label={busy?'Submitting…':'Submit for review'} disabled={busy||loading||readFailed||!orgs.some(o=>o.value===orgId)} onPress={()=>void submit()}/></View>:<View style={s.card}><Text style={s.muted}>Verify your email and organization. Only active verified organization owners can submit vacancies.</Text></View>}
 <Text style={s.title}>Your submissions</Text>{loading?<ActivityIndicator/>:readFailed?<Text style={s.muted}>Submissions are unavailable until refreshed.</Text>:items.length===0?<Text style={s.muted}>No submissions yet.</Text>:items.map(j=><View key={j.id} style={s.card}><Text style={s.title}>{j.title}</Text><LabelPill label={j.status} tone={j.status==='PUBLISHED'?'mint':'light'}/><Text style={s.muted}>{j.city} · closes {new Date(j.closesAt).toLocaleDateString()}</Text>{j.status!=='WITHDRAWN'&&(withdraw===j.id?<><Text style={s.muted}>Remove this listing from public discovery?</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}><PremiumButton label="Cancel" secondary disabled={busy} onPress={()=>setWithdraw(null)}/><PremiumButton label="Confirm withdrawal" disabled={busy} onPress={()=>void remove(j.id)}/></View></>:<PremiumButton label="Withdraw" secondary disabled={busy} onPress={()=>setWithdraw(j.id)}/>)}</View>)}<View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6}}>{pages.length>0&&<PremiumButton secondary label="Newer submissions" disabled={busy||loading} onPress={()=>{setLoading(true);setPages(p=>p.slice(0,-1))}}/>}<Text style={s.muted}>Page {pages.length+1}</Text>{nextCursor&&<PremiumButton secondary label="Older submissions" disabled={busy||loading} onPress={()=>{setLoading(true);setPages(p=>[...p,nextCursor])}}/>}{pages.length>0&&<PremiumButton secondary label="Latest submissions" disabled={busy||loading} onPress={()=>{setLoading(true);setPages([])}}/>}</View></ScrollView>
}
