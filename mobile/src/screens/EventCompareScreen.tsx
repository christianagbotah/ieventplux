import {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,Pressable,ScrollView,Share,StyleSheet,Text,TextInput,View} from 'react-native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {absoluteUrl,api,formatDateTime,formatMinor,type DiscoveryEventCard,type NativeCompareEvent} from '../api/client'
import {comparePrice,toggleCompareId,verifiedCompareRows} from '../lib/native-compare-policy'
import {comparePath} from '../lib/public-event-compare'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,SectionHeading,mobileDesign} from '../ui/PremiumUI'
type Props=NativeStackScreenProps<RootStackParamList,'EventCompare'>
const label=(value?:string|null)=>value?.replaceAll('_',' ').toLowerCase()||'See event details'
export default function EventCompareScreen({navigation}:Props){
 const s=useAdaptiveStyles(base)
 const [query,setQuery]=useState(''),[results,setResults]=useState<DiscoveryEventCard[]>([]),[ids,setIds]=useState<string[]>([])
 const [names,setNames]=useState<Record<string,string>>({}),[compared,setCompared]=useState<NativeCompareEvent[]|null>(null)
 const [loading,setLoading]=useState(true),[reviewing,setReviewing]=useState(false),[error,setError]=useState(''),[compareError,setCompareError]=useState('')
 const [retry,setRetry]=useState(0),[excluded,setExcluded]=useState(false)
 const review=useRef<AbortController|null>(null),search=useRef<AbortController|null>(null)
 useEffect(()=>{
  const c=new AbortController();search.current=c
  setLoading(true);setError('')
  const timer=setTimeout(()=>void api.discovery.compareSearch(query.trim(),c.signal).then(r=>{
   if(!c.signal.aborted)setResults(r.items)
  }).catch(()=>{if(!c.signal.aborted){setResults([]);setError('Events could not be loaded. Try again.')}}).finally(()=>{if(!c.signal.aborted)setLoading(false)}),250)
  return()=>{clearTimeout(timer);c.abort()}
 },[query,retry])
 useEffect(()=>()=>review.current?.abort(),[])
 const changeSelection=(id:string,title?:string)=>{
  review.current?.abort();setReviewing(false);setCompared(null);setCompareError('');setExcluded(false)
  setIds(previous=>toggleCompareId(previous,id))
  if(title)setNames(previous=>({...previous,[id]:title}))
 }
 const compare=async()=>{
  if(ids.length<2||reviewing)return
  review.current?.abort();const c=new AbortController();review.current=c
  const requested=[...ids]
  setCompared(null);setReviewing(true);setCompareError('');setExcluded(false)
  try{
   const response=await api.discovery.compare(requested,c.signal)
   if(c.signal.aborted)return
   const rows=verifiedCompareRows(requested,response.items)
   setCompared(rows);setExcluded(rows.length<requested.length)
  }catch{if(!c.signal.aborted)setCompareError('Comparison unavailable. Refresh and try again.')}
  finally{if(!c.signal.aborted)setReviewing(false)}
 }
 const share=async()=>{
  if(!compared||compared.length<2)return
  const url=absoluteUrl('/#'+comparePath(compared.map(row=>row.id)))
  if(!url||!url.startsWith('https://')){setCompareError('A secure comparison link is unavailable.');return}
  try{await Share.share({message:'Compare events on iEventPlux: '+url})}catch{setCompareError('Could not open sharing. Try again.')}
 }
 const fields:{title:string;value:(e:NativeCompareEvent)=>string}[]=[
  {title:'Start',value:e=>formatDateTime(e.startsAt)},
  {title:'End',value:e=>formatDateTime(e.endsAt)},
  {title:'Format',value:e=>label(e.mode)},
  {title:'Location',value:e=>e.mode==='VIRTUAL'?'Online, anywhere':[e.city,e.country].filter(Boolean).join(', ')||'See event details'},
  {title:'Entry',value:e=>comparePrice(e.ticketTypes??[],formatMinor)},
  {title:'Organizer',value:e=>e.org.name},
  {title:'Status',value:e=>label(e.status)}
 ]
 return <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
  <SectionHeading title="Compare public events" subtitle="Choose up to three events. Prices stay in their original currencies; times use your device timezone."/>
  <View style={s.card}><Text style={s.heading}>{ids.length} of 3 selected</Text>
   {ids.map(id=><View key={id} style={s.row}><Text style={[s.body,{flex:1}]}>{names[id]??'Selected event'}</Text><Pressable accessibilityRole="button" accessibilityLabel={'Remove '+(names[id]??'event')} onPress={()=>changeSelection(id)} style={s.action}><Text style={s.accent}>Remove</Text></Pressable></View>)}
   <PremiumButton label={reviewing?'Checking events…':'Compare selected events'} disabled={ids.length<2||reviewing} onPress={()=>void compare()}/>
  </View>
  {compareError?<Text accessibilityRole="alert" style={s.body}>{compareError}</Text>:null}
  {compared?<View style={s.card}><SectionHeading title="Comparison results"/>
   {excluded?<Text accessibilityRole="alert" style={s.body}>Some selected events are no longer public or available. They have been excluded from the results.</Text>:null}
   {!compared.length?<Text style={s.body}>No public events remain in this selection.</Text>:<ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{gap:6}}>
    <View style={{gap:0}}>
     <View style={s.tableRow}>{compared.map(event=><View key={event.id} style={s.tableCell}><Text style={s.heading}>{event.title}</Text></View>)}</View>
     {fields.map(field=><View key={field.title} style={s.tableRow}>{compared.map(event=><View key={event.id} style={s.tableCell}><Text style={s.caption}>{field.title}</Text><Text style={s.body}>{field.value(event)}</Text></View>)}</View>)}
     <View style={s.tableRow}>{compared.map(event=><View key={event.id} style={s.tableCell}><PremiumButton secondary label="View event" onPress={()=>navigation.navigate('EventDetail',{eventId:event.id})}/></View>)}</View>
    </View>
   </ScrollView>}
   {compared.length>=2?<PremiumButton secondary label="Share comparison" onPress={()=>void share()}/>:null}
  </View>:null}
  <SectionHeading title="Find events to compare"/>
  <TextInput style={s.input} accessibilityLabel="Search public events to compare" value={query} onChangeText={value=>{search.current?.abort();setLoading(true);setQuery(value)}} placeholder="Search events or locations" placeholderTextColor={s.caption.color}/>
  {loading?<ActivityIndicator color={mobileDesign.emerald}/>:error?<View style={s.card}><Text accessibilityRole="alert" style={s.body}>{error}</Text><PremiumButton secondary label="Retry search" onPress={()=>setRetry(n=>n+1)}/></View>:results.length?results.map(event=>{
   const selected=ids.includes(event.id),disabled=!selected&&ids.length>=3
   return <Pressable key={event.id} accessibilityRole="checkbox" accessibilityState={{checked:selected,disabled}} disabled={disabled} onPress={()=>changeSelection(event.id,event.title)} style={[s.card,s.row,disabled&&{opacity:.6}]}><View style={{flex:1,minWidth:0}}><Text style={s.heading} numberOfLines={2}>{event.title}</Text><Text style={s.body}>{formatDateTime(event.startsAt)}</Text></View><Text style={s.accent}>{selected?'Selected ✓':'Select +'}</Text></Pressable>
  }):<Text style={s.body}>No matching public events. Try another search.</Text>}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,gap:10,paddingBottom:24},card:{backgroundColor:'#fff',padding:10,gap:8,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12},heading:{fontSize:14,fontWeight:'800',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},caption:{fontSize:12,fontWeight:'600',color:mobileDesign.inkMuted},accent:{fontSize:13,fontWeight:'700',color:mobileDesign.emerald},row:{flexDirection:'row',alignItems:'center',gap:8,minHeight:44},action:{minHeight:44,justifyContent:'center',paddingHorizontal:6},tableRow:{flexDirection:'row',alignItems:'stretch',gap:6},tableCell:{width:182,padding:8,borderTopWidth:1,borderColor:mobileDesign.border,gap:4},input:{backgroundColor:'#fff',color:mobileDesign.ink,minHeight:44,borderWidth:1,borderRadius:10,borderColor:mobileDesign.border,paddingHorizontal:10}})
