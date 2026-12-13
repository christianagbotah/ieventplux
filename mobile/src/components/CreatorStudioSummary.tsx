import {useCallback,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {Pressable,StyleSheet,Text,View} from 'react-native'
import {api,formatMinor} from '../api/client'
import {creatorDashboardSummary} from '../lib/creator-dashboard'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumBackdrop,mobileDesign} from '../ui/PremiumUI'

type Summary=NonNullable<ReturnType<typeof creatorDashboardSummary>>
export function CreatorStudioSummary({orgId,orgName,role,viewer}:{orgId:string;orgName:string;role:string;viewer:string}){
 const styles=useAdaptiveStyles(base)
 const [data,setData]=useState<Summary|null>(null),[error,setError]=useState(false),[attempt,retry]=useState(0)
 useFocusEffect(useCallback(()=>{
  setData(null);setError(false)
  const request=new AbortController()
  void api.organizer.creatorOverview(orgId,viewer,request.signal).then(raw=>{
   if(request.signal.aborted)return
   const parsed=creatorDashboardSummary(raw,role)
   if(!parsed)throw new Error('Invalid studio overview.')
   setData(parsed)
  }).catch(()=>{if(!request.signal.aborted)setError(true)})
  return()=>request.abort()
 },[orgId,viewer,role,attempt]))

 const amounts=data&&data.grossSalesMinor!==null?formatMinor(data.grossSalesMinor):null
 return <View style={styles.section}>
  <View style={styles.hero}><PremiumBackdrop mode="midnight"/>
   <Text accessibilityRole="header" style={styles.title}>Creator Studio</Text>
   <Text style={styles.subtitle}>{orgName}</Text>
   {amounts!==null?<View style={styles.moneyBlock}>
    <Text style={styles.kicker}>RECORDED GROSS TICKET SALES</Text>
    <Text style={styles.amount}>{amounts}</Text>
    <Text style={styles.subtitle}>Paid ticket orders only. Not earnings or an available balance.</Text>
   </View>:null}
  </View>
  {data?<View style={styles.grid}>
   {([['Followers',data.followers],['Published or scheduled',data.published],['Draft events',data.drafts],['Live events',data.live],['Tickets issued',data.tickets]] as const).map(([label,value])=>value===null?null:
    <View key={label} style={styles.stat}><Text style={styles.statValue}>{value.toLocaleString('en-GH')}</Text><Text style={styles.statLabel}>{label}</Text></View>)}
  </View>:error?<Pressable accessibilityRole="button" accessibilityLabel="Retry Creator Studio summary" style={styles.retry} onPress={()=>retry(n=>n+1)}>
   <Text style={styles.statLabel}>Studio totals are unavailable. Try again.</Text></Pressable>:
   <Text style={styles.statLabel} accessibilityLiveRegion="polite">Loading studio totals…</Text>}
 </View>
}
const base=StyleSheet.create({
 section:{gap:8},
 hero:{overflow:'hidden',borderRadius:16,backgroundColor:'#102b34',padding:14,gap:3},
 title:{color:'#fff',fontSize:23,lineHeight:29,fontWeight:'900'},
 subtitle:{color:'#e4f4ef',fontSize:13,lineHeight:19},
 moneyBlock:{borderTopWidth:1,borderColor:'#50706f',paddingTop:10,marginTop:8,gap:3},
 kicker:{color:'#b7f5e9',fontSize:11,lineHeight:16,fontWeight:'900',letterSpacing:.5},
 amount:{color:'#fff',fontSize:29,lineHeight:36,fontWeight:'900'},
 grid:{flexDirection:'row',flexWrap:'wrap',gap:8},
 stat:{flexGrow:1,flexBasis:'42%',padding:10,borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:mobileDesign.white},
 statValue:{fontSize:21,fontWeight:'900',color:mobileDesign.ink},
 statLabel:{fontSize:13,lineHeight:20,color:mobileDesign.inkMuted},
 retry:{minHeight:44,justifyContent:'center',paddingHorizontal:8},
})
