import {useCallback,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {Pressable,StyleSheet,Text,View,useWindowDimensions,type LayoutChangeEvent} from 'react-native'
import {api,formatMinor} from '../api/client'
import {creatorDashboardSummary} from '../lib/creator-dashboard'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {mobileDesign} from '../ui/PremiumUI'
import Svg,{Defs,LinearGradient,Rect,Stop} from 'react-native-svg'

type Summary=NonNullable<ReturnType<typeof creatorDashboardSummary>>
export function CreatorStudioSummary({orgId,orgName,role,viewer}:{orgId:string;orgName:string;role:string;viewer:string}){
 const styles=useAdaptiveStyles(baseStyles)
 const {width,fontScale}=useWindowDimensions()
 const stacked=width<340||fontScale>1.25
 const [data,setData]=useState<Summary|null>(null),[error,setError]=useState(false),[attempt,retry]=useState(0)
 const [salesCard,setSalesCard]=useState({width:0,height:0})
 const measureSalesCard=useCallback(({nativeEvent}:LayoutChangeEvent)=>{
  const {width,height}=nativeEvent.layout
  setSalesCard(previous=>previous.width===width&&previous.height===height?previous:{width,height})
 },[])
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
  <View style={styles.brandRow}>
   <View style={styles.brandBadge}><Text style={styles.brandSpark} accessibilityElementsHidden importantForAccessibility="no">✦</Text></View>
   <Text style={styles.brand} accessibilityRole="header">Creator Studio</Text>
  </View>
  <Text accessibilityRole="header" style={styles.title}>Welcome, Creator</Text>
  <Text style={styles.subtitle}>{orgName}</Text>
  {amounts!==null?<View style={styles.moneyBlock} onLayout={measureSalesCard}>
   {salesCard.width>0&&salesCard.height>0?<Svg width={salesCard.width} height={salesCard.height} style={styles.moneyGradient} pointerEvents="none" accessible={false}>
    <Defs><LinearGradient id="creatorSalesGradient" x1="0%" y1="100%" x2="100%" y2="0%">
     <Stop offset="0%" stopColor="#006982"/><Stop offset="40%" stopColor="#5f399b"/>
     <Stop offset="72%" stopColor="#a81d59"/><Stop offset="100%" stopColor="#9f362d"/>
    </LinearGradient></Defs>
    <Rect width={salesCard.width} height={salesCard.height} fill="url(#creatorSalesGradient)"/>
   </Svg>:null}
   <Text style={styles.kicker}>RECORDED GROSS TICKET SALES</Text>
   <Text style={styles.amount}>{amounts}</Text>
   <Text style={styles.moneyNote}>Paid ticket orders only. Not earnings or an available balance.</Text>
  </View>:null}
  {data?<View style={styles.grid}>
   {([['Followers',data.followers,'♙'],['Published or scheduled',data.published,'▣'],['Draft events',data.drafts,'◇'],['Live events',data.live,'◉'],['Tickets issued',data.tickets,'◈']] as const).map(([label,value,symbol])=>value===null?null:
    <View key={label} style={[styles.stat,stacked&&styles.statStack]}>
     <View style={styles.statBadge} accessibilityElementsHidden importantForAccessibility="no"><Text style={styles.statSymbol}>{symbol}</Text></View>
     <Text style={styles.statLabel}>{label}</Text><Text style={styles.statValue}>{value.toLocaleString('en-GH')}</Text>
    </View>)}
  </View>:error?<Pressable accessibilityRole="button" accessibilityLabel="Retry Creator Studio summary" style={styles.retry} onPress={()=>retry(n=>n+1)}>
   <Text style={styles.statLabel}>Studio totals are unavailable. Try again.</Text></Pressable>:
   <Text style={styles.statLabel} accessibilityLiveRegion="polite">Loading studio totals…</Text>}
 </View>
}
const baseStyles=StyleSheet.create({
 section:{gap:12,paddingVertical:6},
 brandRow:{flexDirection:'row',alignItems:'center',gap:9},
 brandBadge:{width:30,height:30,borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:'#c52165'},
 brandSpark:{color:'#fff',fontSize:19,fontWeight:'600'},
 brand:{color:mobileDesign.ink,fontSize:18,lineHeight:24,fontWeight:'600'},
 title:{color:mobileDesign.ink,fontSize:22,lineHeight:29,fontWeight:'600',marginTop:2},
 subtitle:{color:mobileDesign.inkMuted,fontSize:13,lineHeight:19},
 moneyBlock:{overflow:'hidden',borderRadius:16,backgroundColor:'#6b2859',padding:15,gap:5},
 moneyGradient:{position:'absolute',top:0,left:0},
 kicker:{color:'#fff',fontSize:11,lineHeight:16,fontWeight:'600',letterSpacing:.5},
 amount:{color:'#fff',fontSize:34,lineHeight:40,fontWeight:'700',fontVariant:['tabular-nums']},
 moneyNote:{color:'#fff',fontSize:13,lineHeight:19},
 grid:{flexDirection:'row',flexWrap:'wrap',gap:8},
 stat:{flexGrow:1,flexBasis:'42%',padding:12,gap:3,borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:mobileDesign.white},
 statStack:{flexBasis:'100%'},
 statBadge:{width:24,height:24,alignItems:'center',justifyContent:'center',marginBottom:3},
 statSymbol:{color:mobileDesign.emerald,fontWeight:'500',fontSize:16},
 statValue:{fontSize:22,lineHeight:28,fontWeight:'600',color:mobileDesign.ink,fontVariant:['tabular-nums']},
 statLabel:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},
 retry:{minHeight:44,justifyContent:'center',paddingHorizontal:8},
})
