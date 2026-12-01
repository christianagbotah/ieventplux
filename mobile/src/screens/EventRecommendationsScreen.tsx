import {useCallback,useRef,useState} from 'react'
import {ScrollView,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {api,formatDateTime} from '../api/client'
import {PremiumButton,SectionHeading,mobileDesign} from '../ui/PremiumUI'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {validatedRecommendations,type NativeRecommendationResult} from '../lib/native-recommendations'
type Props=NativeStackScreenProps<RootStackParamList,'EventRecommendations'>
export default function EventRecommendationsScreen(props:Props){
 const {user,status}=useSession(),s=useAdaptiveStyles(base)
 if(status==='restoring')return <View style={s.content}><Text style={s.body}>Checking your account…</Text></View>
 if(!user||status!=='authenticated')return <View style={s.content}><SectionHeading title="Event recommendations"/><Text style={s.body}>Sign in to explore upcoming event picks. Personalization is optional.</Text><PremiumButton label="Sign in" onPress={()=>props.navigation.navigate('Login')}/></View>
 return <Recommendations key={user.id} owner={user.id} navigation={props.navigation}/>
}
function Recommendations({owner,navigation}:{owner:string;navigation:Props['navigation']}){
 const s=useAdaptiveStyles(base),request=useRef<AbortController|null>(null),focused=useRef(false)
 const [data,setData]=useState<NativeRecommendationResult|null>(null),[personalize,setPersonalize]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState('')
 const load=useCallback(async(consent:boolean)=>{
  if(!focused.current)return
  request.current?.abort();const controller=new AbortController();request.current=controller
  setPersonalize(consent);setData(null);setBusy(true);setError('')
  try{
   const response=await api.discovery.recommendations(owner,consent,controller.signal)
   if(!focused.current||controller.signal.aborted)return
   const result=validatedRecommendations(response,consent)
   if(!result)throw Error('Recommendation response could not be verified.')
   setData(result)
  }catch(e){if(focused.current&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Recommendations unavailable.')}
  finally{if(focused.current&&request.current===controller){request.current=null;setBusy(false)}}
 },[owner])
 useFocusEffect(useCallback(()=>{focused.current=true;void load(false);return()=>{focused.current=false;request.current?.abort();request.current=null}},[load]))
 return <ScrollView style={s.screen} contentContainerStyle={s.content}>
  <SectionHeading title={data?.personalized?'Picked for you':'Upcoming event picks'} subtitle="Public catalogue suggestions. No external AI provider is required."/>
  <View style={s.card}><Text style={s.heading}>Optional personalization</Text><Text style={s.body}>Use your public-event tickets, saved events and followed organizers for this view only. No history is sent to an external AI provider. Reopening this screen starts with general suggestions.</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}><PremiumButton label={personalize?'Use general suggestions':'Use my history'} disabled={busy} onPress={()=>void load(!personalize)}/><PremiumButton secondary label="Refresh suggestions" disabled={busy} onPress={()=>void load(personalize)}/></View></View>
  {busy&&<Text style={s.body}>Loading suggestions…</Text>}
  {!!error&&<Text accessibilityRole="alert" style={s.body}>{error}</Text>}
  {!!data?.note&&<Text style={s.body}>{data.note}</Text>}
  {data&&!data.items.length&&<Text style={s.body}>No upcoming recommendations in the current catalogue.</Text>}
  {data?.items.map(event=><View key={event.id} style={s.card}><Text style={s.heading}>{event.title}</Text><Text style={s.body}>{formatDateTime(event.startsAt)} · {event.city??'See event details'}</Text>{!!data.reasons[event.id]&&<Text style={s.body}>{data.reasons[event.id]}</Text>}<PremiumButton label="View event" secondary onPress={()=>navigation.navigate('EventDetail',{eventId:event.id})}/></View>)}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24,gap:8},card:{padding:10,borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',gap:8},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted}})
