import {useCallback,useRef,useState} from 'react'
import {ActivityIndicator,ScrollView,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,formatMinor} from '../api/client'
import {purchaseTracking,stockHoldLabel,type PurchaseRequestDetail} from '../lib/marketplace-requests'
import {MarketplaceActivity} from '../components/MarketplaceActivity'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
type Props=NativeStackScreenProps<RootStackParamList,'PurchaseRequests'>
export default function PurchaseRequestsScreen({navigation,route}:Props){
 const {user,status}=useSession()
 const s=useAdaptiveStyles(base)
 if(status==='restoring')return <ActivityIndicator/>
 if(!user)return <View style={[s.screen,s.content]}><Text style={s.title}>Sign in to view your purchase requests.</Text><PremiumButton label="Sign in" onPress={()=>navigation.navigate('Login',{returnTo:'PurchaseRequests',purchaseRequestId:route.params?.id})}/></View>
 return route.params?.id?<Detail key={user.id+':'+route.params.id} id={route.params.id} navigation={navigation}/>:<ScrollView style={s.screen} contentContainerStyle={s.content}><Text style={s.title}>Purchase requests</Text><Text style={s.muted}>Track your submitted requests or incoming seller requests.</Text><MarketplaceActivity userId={user.id} initiallyExpanded onOpen={(_slug,id)=>navigation.push('PurchaseRequests',{id})}/><PremiumButton secondary label="Continue shopping" onPress={()=>navigation.navigate('Marketplace')}/></ScrollView>
}
function Detail({id,navigation}:{id:string;navigation:Props['navigation']}){
 const s=useAdaptiveStyles(base),[data,setData]=useState<PurchaseRequestDetail|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0),generation=useRef(0)
 useFocusEffect(useCallback(()=>{
  const c=new AbortController(),g=++generation.current
  const load=async()=>{try{const r=await api.marketplace.purchaseRequestDetail(id,c.signal);if(g===generation.current&&!c.signal.aborted){setData(r);setError('')}}catch(e){if(g===generation.current&&!c.signal.aborted){setData(null);setError(e instanceof Error?e.message:'Request unavailable.')}}finally{if(g===generation.current&&!c.signal.aborted)setBusy(false)}}
  setBusy(true);void load();const timer=setInterval(()=>void load(),15000)
  return()=>{generation.current++;c.abort();clearInterval(timer)}
 },[id,revision]))
 const row=data?.request,state=row?purchaseTracking(row):null
 return <ScrollView style={s.screen} contentContainerStyle={s.content}><PremiumButton secondary label="All purchase requests" onPress={()=>navigation.push('PurchaseRequests')}/>{busy&&!row&&<ActivityIndicator/>}{error?<View style={s.card}><Text accessibilityRole="alert" style={s.muted}>{error}</Text><PremiumButton secondary label="Retry" onPress={()=>setRevision(v=>v+1)}/></View>:null}
 {data&&row&&state&&<><View style={s.card}><Text style={s.kicker}>{data.seller?'INCOMING REQUEST':'YOUR PURCHASE REQUEST'}</Text><Text style={s.title}>{row.store.name}</Text><Text style={s.status}>{state.label}</Text><Text style={s.muted}>{new Date(row.createdAt).toLocaleString()}</Text><Text style={s.muted}>Reference</Text><Text selectable style={s.reference}>{row.id}</Text>{!state.terminal&&<View accessibilityLabel={'Request progress '+state.step+' of 4'} style={s.progress}>{['Requested','Acknowledged','Reserved','Reviewed'].map((label,i)=><View key={label} style={s.step}><View style={[s.track,i<state.step&&s.done]}/><Text style={s.stepText}>{label}</Text></View>)}</View>}</View>
 <View style={s.card}><Text style={s.title}>Requested items ({row.unitCount})</Text>{row.items.map(item=><View key={item.variantId} style={s.line}><View style={{flex:1}}><Text style={s.item}>{item.productName}</Text><Text style={s.muted}>{item.variantTitle} · {item.quantity} × {formatMinor(item.unitPriceMinor,item.currency)}</Text></View><Text style={s.item}>{formatMinor(item.lineMinor,item.currency)}</Text></View>)}<View style={s.line}><Text style={s.item}>Merchandise total</Text><Text style={s.total}>{formatMinor(row.totalMinor,row.currency)}</Text></View></View>
 <View style={s.card}><Text style={s.title}>Payment & fulfilment</Text><Text style={s.muted}>No payment collected. This is a purchase request, not a confirmed order.</Text><Text style={s.muted}>{row.stockHold?'Stock hold: '+stockHoldLabel(row.stockHold):'No stock hold created.'}</Text><PremiumButton secondary label="Refresh status" onPress={()=>setRevision(v=>v+1)}/><PremiumButton label={data.seller?'Manage in storefront':'Open storefront'} onPress={()=>navigation.navigate('MarketplaceStore',{slug:row.store.slug})}/></View></>}
 </ScrollView>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:'#f5f7fa'},content:{padding:14,gap:12,paddingBottom:24},card:{padding:14,gap:8,borderRadius:14,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border},title:{fontSize:18,fontWeight:'800',color:mobileDesign.ink},kicker:{fontSize:10,fontWeight:'800',color:mobileDesign.emerald},status:{fontSize:14,fontWeight:'700',color:mobileDesign.emerald},muted:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},reference:{fontSize:12,lineHeight:18,color:mobileDesign.ink},line:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:8,borderTopWidth:1,borderColor:mobileDesign.border,paddingTop:8},item:{fontSize:13,fontWeight:'700',color:mobileDesign.ink},total:{fontSize:17,fontWeight:'800',color:mobileDesign.emerald},progress:{flexDirection:'row',gap:4,marginTop:6},step:{flex:1,gap:4},track:{height:5,borderRadius:3,backgroundColor:mobileDesign.border},done:{backgroundColor:mobileDesign.emerald},stepText:{fontSize:9,color:mobileDesign.inkMuted,textAlign:'center'}})
