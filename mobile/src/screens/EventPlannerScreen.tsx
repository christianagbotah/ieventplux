import {useCallback,useRef,useState} from 'react'
import {Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,formatDateTime,formatMinor} from '../api/client'
import {PremiumButton,SectionHeading,mobileDesign} from '../ui/PremiumUI'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {plannerInput,validPlannerResult,type PlannerWindow,type PlannerResult} from '../lib/native-planner'

type Props=NativeStackScreenProps<RootStackParamList,'EventPlanner'>
const windows:{value:PlannerWindow;label:string}[]=[{value:'THIS_WEEKEND',label:'This weekend'},{value:'NEXT_WEEKEND',label:'Next weekend'},{value:'NEXT_7_DAYS',label:'Next 7 days'}]
export default function EventPlannerScreen({navigation}:Props){
 const s=useAdaptiveStyles(base)
 const [window,setWindow]=useState<PlannerWindow>('THIS_WEEKEND'),[city,setCity]=useState(''),[party,setParty]=useState('1'),[budget,setBudget]=useState('')
 const [categories,setCategories]=useState<{slug:string;name:string}[]>([]),[interests,setInterests]=useState<string[]>([])
 const [result,setResult]=useState<PlannerResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const request=useRef<AbortController|null>(null)
 const clear=()=>{request.current?.abort();request.current=null;setBusy(false);setResult(null);setError('')}
 useFocusEffect(useCallback(()=>{
  let active=true
  void api.discovery.home().then(data=>{if(active)setCategories(data.categories)}).catch(()=>{})
  setBusy(false);setResult(null)
  return()=>{active=false;request.current?.abort();request.current=null}
 },[]))
 const input=plannerInput(window,city,party,budget,interests)
 async function generate(){
  if(!input||request.current)return
  const controller=new AbortController();request.current=controller
  setBusy(true);setResult(null);setError('')
  try{
   const data=await api.discovery.plan(input,controller.signal)
   if(controller.signal.aborted)return
   if(!validPlannerResult(data,input))throw Error('The itinerary estimates could not be verified.')
   setResult(data)
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Planner unavailable. Try again.')}
  finally{if(request.current===controller){request.current=null;setBusy(false)}}
 }
 return <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <SectionHeading title="Plan your events" subtitle="Build a suggested itinerary from the public catalogue. No ticket is reserved."/>
  <View style={s.card}>
   <Text style={s.heading}>When?</Text><View style={s.chips}>{windows.map(item=><Pressable key={item.value} accessibilityRole="button" accessibilityState={{selected:window===item.value}} onPress={()=>{clear();setWindow(item.value)}} style={[s.chip,window===item.value&&s.selected]}><Text style={s.body}>{item.label}</Text></Pressable>)}</View>
   <Text style={s.heading}>City (optional)</Text><TextInput accessibilityLabel="City" value={city} onChangeText={v=>{clear();setCity(v)}} maxLength={60} style={s.input} placeholder="Any city" placeholderTextColor={s.body.color}/>
   <View style={s.fields}><View style={s.field}><Text style={s.heading}>People (1–12)</Text><TextInput accessibilityLabel="Number of people" keyboardType="number-pad" value={party} maxLength={2} onChangeText={v=>{clear();setParty(v)}} style={s.input}/></View><View style={s.field}><Text style={s.heading}>Total budget (₵)</Text><TextInput accessibilityLabel="Optional total budget in cedis" keyboardType="decimal-pad" value={budget} maxLength={9} onChangeText={v=>{clear();setBudget(v)}} style={s.input} placeholder="Optional" placeholderTextColor={s.body.color}/></View></View>
   {!!categories.length&&<><Text style={s.heading}>Interests (up to 4)</Text><View style={s.chips}>{categories.slice(0,20).map(c=><Pressable key={c.slug} accessibilityRole="button" accessibilityState={{selected:interests.includes(c.slug)}} disabled={!interests.includes(c.slug)&&interests.length===4} style={[s.chip,interests.includes(c.slug)&&s.selected]} onPress={()=>{clear();setInterests(old=>old.includes(c.slug)?old.filter(v=>v!==c.slug):[...old,c.slug].slice(0,4))}}><Text style={s.body}>{c.name}</Text></Pressable>)}</View></>}
   {!input&&<Text style={s.body}>Enter 1–12 people and an optional valid budget up to ₵100,000.00.</Text>}
   <PremiumButton label={busy?'Planning…':'Build itinerary'} disabled={busy||!input} onPress={()=>void generate()}/>
   {busy&&<PremiumButton label="Cancel" secondary onPress={clear}/>}
  </View>
  {!!error&&<Text accessibilityRole="alert" style={s.body}>{error}</Text>}
  {result&&<><View style={s.card}><Text style={s.heading}>{result.window.label}</Text><Text style={s.body}>{result.summary}</Text>{!!result.note&&<Text style={s.body}>{result.note}</Text>}
   {!result.empty&&<><Text style={s.caption}>Estimated ticket total · {result.partySize} {result.partySize===1?'person':'people'}</Text><Text style={s.total}>{result.estTotalMinor===null?'Not confirmed':formatMinor(result.estTotalMinor)}</Text>{result.estTotalMinor===null&&<Text style={s.body}>Known subtotal {formatMinor(result.knownSubtotalMinor)} · {result.unknownCount} unconfirmed {result.unknownCount===1?'event':'events'}</Text>}
   {!!result.budgetNote&&<Text style={s.body}>{result.budgetNote}</Text>}<Text style={s.caption}>Excludes fees and travel. Check current availability, event times and possible overlaps before buying.</Text></>}</View>
   {result.days.map(day=><View key={day.date} style={s.group}><SectionHeading title={day.date}/>{day.picks.map(pick=><View key={pick.event.id} style={s.card}><Text style={s.heading}>{pick.event.title}</Text><Text style={s.body}>{formatDateTime(pick.event.startsAt)} · {pick.event.city??'See event details'}</Text><Text style={s.body}>{pick.reason}</Text><Text style={s.total}>{pick.estMinor===null?'Price unconfirmed':formatMinor(pick.estMinor)+' / person'}</Text><PremiumButton secondary label="View event" onPress={()=>navigation.navigate('EventDetail',{eventId:pick.event.id})}/></View>)}</View>)}</>}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:28,gap:8},card:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,padding:10,gap:8},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},caption:{fontSize:12,color:mobileDesign.inkMuted},total:{fontSize:18,fontWeight:'800',color:mobileDesign.ink},input:{borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,minHeight:44,paddingHorizontal:12,color:mobileDesign.ink,fontSize:14},fields:{flexDirection:'row',flexWrap:'wrap',gap:10},field:{flex:1,minWidth:115,gap:6},chips:{flexDirection:'row',flexWrap:'wrap',gap:6},chip:{borderWidth:1,borderColor:mobileDesign.border,paddingHorizontal:10,paddingVertical:6,minHeight:44,justifyContent:'center',borderRadius:10},selected:{borderColor:'#12836c',borderWidth:2},group:{gap:8}})
