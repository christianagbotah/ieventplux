import {useCallback,useRef,useState} from 'react'
import {ScrollView,View,Text,StyleSheet} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import {api} from '../api/client'
import {creatorReviewLabel,type CreatorReview} from '../lib/creator-review'

type Props=NativeStackScreenProps<RootStackParamList,'CreatorReview'>
export default function CreatorReviewScreen({route,navigation}:Props){
 const {user,status}=useSession(),styles=useAdaptiveStyles(baseStyles)
 if(!user||status!=='authenticated')return <View style={styles.content}><Text style={styles.body}>Sign in through your organizer workspace to see creator media.</Text><PremiumButton label="Organizer workspace" onPress={()=>navigation.navigate('OrganizerStudio')}/></View>
 return <Review key={user.id+':'+route.params.orgId} owner={user.id} orgId={route.params.orgId}/>
}
function Review({owner,orgId}:{owner:string;orgId:string}){
 const styles=useAdaptiveStyles(baseStyles),revision=useRef(0)
 const [data,setData]=useState<CreatorReview|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const load=useCallback(async()=>{
  const rev=++revision.current;setLoading(true);setData(null);setError('')
  try{const result=await api.organizer.creatorReview(orgId,owner);if(rev===revision.current)setData(result)}
  catch(e){if(rev===revision.current)setError(e instanceof Error?e.message:'Creator review unavailable.')}
  finally{if(rev===revision.current)setLoading(false)}
 },[owner,orgId])
 useFocusEffect(useCallback(()=>{void load();return()=>{revision.current++;setData(null)}},[load]))
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
  <Text style={styles.title}>Creator media</Text><Text style={styles.body}>Private review status for this organization. Ready media may still be restricted by event visibility. Native video submission is not available yet.</Text>
  <PremiumButton label={loading?'Refreshing…':'Refresh review status'} secondary disabled={loading} onPress={()=>void load()}/>
  {!!error&&<Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
  {loading&&<Text style={styles.body}>Loading private review queue…</Text>}
  {data&&<><View style={styles.metrics}>{[{label:'Submitted',value:data.counts.total},{label:'Pending',value:data.counts.pending},{label:'Ready',value:data.counts.ready}].map(item=><View key={item.label} style={styles.metric}><Text style={styles.number}>{item.value.toLocaleString('en-US')}</Text><Text style={styles.body}>{item.label}</Text></View>)}</View>
  <View style={styles.card}><Text style={styles.heading}>{data.enabled?'Web intake pilot available':'Video intake disabled'}</Text><Text style={styles.body}>{data.counts.pending} of {data.maxPending} review slots used. No pending clip is public simply because it was submitted.</Text></View>
  <Text style={styles.heading}>Recent submissions ({data.clips.length})</Text>
  {!data.clips.length&&<Text style={styles.body}>No event clips submitted yet.</Text>}
  {data.clips.map(clip=><View key={clip.id} style={styles.card}><Text style={styles.heading}>{clip.caption||clip.event?.title||'Event clip'}</Text><Text style={styles.body}>{creatorReviewLabel(clip.status)}</Text><Text style={styles.body}>{clip.event?.title??'Event unavailable'} · {new Date(clip.createdAt).toLocaleDateString('en-GH')}</Text></View>)}</>}
 </ScrollView>
}
const baseStyles=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:14,gap:10,paddingBottom:24},title:{fontSize:20,fontWeight:'700',color:mobileDesign.ink},heading:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},metrics:{flexDirection:'row',gap:8,flexWrap:'wrap'},metric:{flexGrow:1,minWidth:90,padding:12,gap:4,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',borderRadius:14},number:{fontSize:22,fontWeight:'800',color:mobileDesign.ink},card:{padding:12,gap:6,borderRadius:14,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff'}})
