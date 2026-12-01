import {useCallback,useRef,useState} from 'react'
import {ScrollView,Text,View,StyleSheet} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {api,formatMinor} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,SectionHeading,mobileDesign} from '../ui/PremiumUI'
import {promotionSpend,promotionStatus,type PromotionOverview} from '../lib/promotion-overview'
type Props=NativeStackScreenProps<RootStackParamList,'PromotionOverview'>
export default function PromotionOverviewScreen({route,navigation}:Props){
 const {user,status}=useSession(),s=useAdaptiveStyles(base)
 if(!user||status!=='authenticated')return <View style={s.content}><Text style={s.body}>Sign in through your organizer workspace.</Text><PremiumButton label="Organizer workspace" onPress={()=>navigation.navigate('OrganizerStudio')}/></View>
 return <Overview key={user.id+':'+route.params.orgId} owner={user.id} orgId={route.params.orgId}/>
}
function Overview({owner,orgId}:{owner:string;orgId:string}){
 const s=useAdaptiveStyles(base),active=useRef(false),request=useRef<AbortController|null>(null),selected=useRef(1)
 const [data,setData]=useState<PromotionOverview|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState('')
 const load=useCallback(async(page=selected.current)=>{
  if(!active.current)return
  request.current?.abort();const c=new AbortController();request.current=c;setBusy(true);setData(null);setError('')
  try{const result=await api.organizer.promotions(orgId,owner,page,c.signal);if(active.current&&!c.signal.aborted){selected.current=page;setData(result)}}
  catch(e){if(active.current&&!c.signal.aborted)setError(e instanceof Error?e.message:'Campaign history unavailable.')}
  finally{if(request.current===c){request.current=null;if(active.current)setBusy(false)}}
 },[owner,orgId])
 useFocusEffect(useCallback(()=>{active.current=true;void load();return()=>{active.current=false;request.current?.abort();request.current=null}},[load]))
 return <ScrollView style={s.screen} contentContainerStyle={s.content}>
  <SectionHeading title="Promotions" subtitle="Recorded campaign history and delivery metrics."/>
  <View style={s.card}><Text style={s.heading}>{data?.paidPromotionsAvailable===true?'Paid promotion capability reported available':data?'Paid promotions unavailable':'Availability not verified'}</Text><Text style={s.body}>Campaign history only. New campaigns and paid delivery controls are unavailable here. No charge is initiated. Recorded spend is not proof of payment or settlement.</Text><PremiumButton secondary label={busy?'Refreshing…':'Refresh'} disabled={busy} onPress={()=>void load()}/></View>
  {!!error&&<Text accessibilityRole="alert" style={s.body}>{error}</Text>}
  {data&&<><Text style={s.body}>{data.total} recorded campaigns</Text>{!data.items.length&&<Text style={s.body}>No recorded campaigns.</Text>}
  {data.items.map(row=>{const spend=promotionSpend(row);return <View key={row.id} style={s.card}><Text style={s.heading}>{row.name}</Text><Text style={s.body}>{row.event.title} · {promotionStatus(row,data.paidPromotionsAvailable)}</Text><View style={s.metrics}>{[{label:'Impressions',value:row.metrics.impressions},{label:'Clicks',value:row.metrics.clicks},{label:'Conversions',value:row.metrics.conversions},{label:'Unique users',value:row.metrics.uniqueUsers}].map(metric=><View key={metric.label} style={s.metric}><Text style={s.heading}>{metric.value.toLocaleString('en-US')}</Text><Text style={s.body}>Recorded {metric.label.toLowerCase()}</Text></View>)}</View><Text style={s.body}>Recorded spend / budget</Text><Text style={s.heading}>{formatMinor(row.spentMinor)} / {formatMinor(row.budgetMinor)}</Text><Text style={s.body}>{spend?'Recorded remaining: '+formatMinor(spend.remainingMinor):'Amounts need reconciliation.'}</Text></View>})}
  {(data.page>1||data.hasMore)&&<View style={s.metrics}><PremiumButton secondary label="Previous" disabled={busy||data.page<=1} onPress={()=>void load(data.page-1)}/><Text style={s.body}>Page {data.page}</Text><PremiumButton secondary label="Next" disabled={busy||!data.hasMore} onPress={()=>void load(data.page+1)}/></View>}</>}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:14,paddingBottom:24,gap:12},card:{padding:12,gap:8,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:14},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},metrics:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center'},metric:{flexBasis:'45%',flexGrow:1,padding:8,borderWidth:1,borderColor:mobileDesign.border,borderRadius:8}})
