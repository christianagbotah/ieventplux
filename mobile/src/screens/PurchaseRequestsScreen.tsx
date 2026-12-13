import {useCallback,useRef,useState} from 'react'
import {ActivityIndicator,ScrollView,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,formatMinor} from '../api/client'
import {purchaseTracking,stockHoldLabel,requestDetailActions,requestDetailActionLabel,requestDetailActionDescription,type RequestDetailAction,type PurchaseRequestDetail} from '../lib/marketplace-requests'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import {FeedbackDialog} from '../components/FeedbackDialog'
import {MarketplaceActivity} from '../components/MarketplaceActivity'
import {MarketplaceTestCheckout} from '../components/MarketplaceTestCheckout'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
type Props=NativeStackScreenProps<RootStackParamList,'PurchaseRequests'>
export default function PurchaseRequestsScreen({navigation,route}:Props){
 const {user,status}=useSession()
 const s=useAdaptiveStyles(base)
 if(status==='restoring')return <ActivityIndicator/>
 if(!user||status!=='authenticated')return <View style={[s.screen,s.content]}><Text style={s.title}>Sign in to view your purchase requests.</Text><PremiumButton label="Sign in" onPress={()=>navigation.navigate('Login',{returnTo:'PurchaseRequests',purchaseRequestId:route.params?.id})}/></View>
 return route.params?.id?<Detail key={user.id+':'+route.params.id} id={route.params.id} owner={user.id} navigation={navigation}/>:<ScrollView style={s.screen} contentContainerStyle={s.content}><Text style={s.title}>Purchase requests</Text><Text style={s.muted}>Track your submitted requests or incoming seller requests.</Text><MarketplaceActivity userId={user.id} initiallyExpanded onOpen={(_slug,id)=>navigation.push('PurchaseRequests',{id})}/><PremiumButton secondary label="Continue shopping" onPress={()=>navigation.navigate('Marketplace')}/></ScrollView>
}
function Detail({id,owner,navigation}:{id:string;owner:string;navigation:Props['navigation']}){
 const s=useAdaptiveStyles(base),[data,setData]=useState<PurchaseRequestDetail|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0),generation=useRef(0)
 const [prompt,setPrompt]=useState<ActionPrompt|null>(null),[acting,setActing]=useState(false),[notice,setNotice]=useState(''),[actionError,setActionError]=useState('')
 const lock=useRef(false),active=useRef(false)
 useFocusEffect(useCallback(()=>{
  const c=new AbortController(),g=++generation.current
  active.current=true
  let loading=false
  const load=async()=>{if(lock.current||loading)return;loading=true;try{const r=await api.marketplace.purchaseRequestDetail(id,c.signal,owner);if(g===generation.current&&!c.signal.aborted){if(r.request.id!==id)throw Error('Unexpected request response.');setData(r);setError('')}}catch(e){if(g===generation.current&&!c.signal.aborted){setData(null);setError(e instanceof Error?e.message:'Request unavailable.')}}finally{loading=false;if(g===generation.current&&!c.signal.aborted)setBusy(false)}}
  setBusy(true);void load();const timer=setInterval(()=>void load(),15000)
  return()=>{active.current=false;generation.current++;c.abort();clearInterval(timer);setPrompt(null)}
 },[id,owner,revision]))
 const confirmAction=(action:RequestDetailAction)=>{
  if(!data||lock.current||!requestDetailActions(data).includes(action))return
  const total=data.request.totalMinor
  setPrompt({title:requestDetailActionLabel(action)+'?',description:requestDetailActionDescription(action),confirmLabel:requestDetailActionLabel(action),onConfirm:()=>void(async()=>{
   if(lock.current||!active.current)return
   lock.current=true;setActing(true);setActionError('');setNotice('')
   const g=generation.current
   try{
    if(action==='RESERVE')await api.marketplace.reservePurchaseStock(id,owner)
    else if(action==='RELEASE')await api.marketplace.releasePurchaseStock(id,owner)
    else if(action==='PREPARE'){const r=await api.marketplace.preparePurchaseCheckout(id,total,owner);if(r.checkoutEnabled!==false||r.paymentCollected!==false)throw Error('Unexpected checkout response.')}
    else {const r=await api.marketplace.decidePurchaseRequest(id,action,owner);if(r.request.id!==id||r.request.status!==action)throw Error('Request status not confirmed.')}
    if(active.current&&g===generation.current)setNotice('Request updated. Refreshing the recorded status.')
   }catch(e){if(active.current&&g===generation.current)setActionError(e instanceof Error?e.message:'Unable to update request.')}
   finally{lock.current=false;if(active.current){setActing(false);setPrompt(null);setRevision(v=>v+1)}}
  })()})
 }
 const row=data?.request,state=row?purchaseTracking(row):null
 return <><ScrollView style={s.screen} contentContainerStyle={s.content}><FeedbackDialog error={actionError} notice={notice} blocked={!!prompt} onDismiss={()=>{setActionError('');setNotice('')}}/><PremiumButton secondary label="All purchase requests" onPress={()=>navigation.push('PurchaseRequests')}/>{busy&&!row&&<ActivityIndicator/>}{error?<View style={s.card}><Text accessibilityRole="alert" style={s.muted}>{error}</Text><PremiumButton secondary label="Retry" onPress={()=>setRevision(v=>v+1)}/></View>:null}
 {data&&row&&state&&<><View style={s.card}><Text style={s.kicker}>{data.seller?'INCOMING REQUEST':'YOUR PURCHASE REQUEST'}</Text><Text style={s.title}>{row.store.name}</Text><Text style={s.status}>{state.label}</Text><Text style={s.muted}>{new Date(row.createdAt).toLocaleString()}</Text><Text style={s.muted}>Reference</Text><Text selectable style={s.reference}>{row.id}</Text>{!state.terminal&&<View accessibilityLabel={'Request progress '+state.step+' of 4'} style={s.progress}>{['Requested','Acknowledged','Reserved','Reviewed'].map((label,i)=><View key={label} style={s.step}><View style={[s.track,i<state.step&&s.done]}/><Text style={s.stepText}>{label}</Text></View>)}</View>}</View>
 <View style={s.card}><Text style={s.title}>Requested items ({row.unitCount})</Text>{row.items.map(item=><View key={item.variantId} style={s.line}><View style={{flex:1,minWidth:0}}><Text style={s.item}>{item.productName}</Text><Text style={s.muted}>{item.variantTitle} · {item.quantity} × {formatMinor(item.unitPriceMinor,item.currency)}</Text></View><Text style={s.item}>{formatMinor(item.lineMinor,item.currency)}</Text></View>)}<View style={s.line}><Text style={s.item}>Merchandise total</Text><Text style={s.total}>{formatMinor(row.totalMinor,row.currency)}</Text></View></View>
 <View style={s.card}><Text style={s.title}>Payment & fulfilment</Text><Text style={s.muted}>No payment collected. This is a purchase request, not a confirmed order.</Text><Text style={s.muted}>{row.stockHold?'Stock hold: '+stockHoldLabel(row.stockHold):'No stock hold created.'}</Text>{!data.seller&&row.stockHold?.checkoutDraft&&<MarketplaceTestCheckout key={owner+':'+id} id={id} owner={owner}/>}<View style={s.actions}>{requestDetailActions(data).map(action=><PremiumButton key={action} secondary={action!=='ACKNOWLEDGED'&&action!=='RESERVE'} label={requestDetailActionLabel(action)} disabled={busy||acting} onPress={()=>confirmAction(action)}/>)}</View><View style={s.actions}><PremiumButton secondary label="Refresh status" disabled={acting} onPress={()=>setRevision(v=>v+1)}/><PremiumButton secondary label={data.seller?'Manage in storefront':'Open storefront'} onPress={()=>navigation.navigate('MarketplaceStore',{slug:row.store.slug})}/></View></View></>}
 </ScrollView><ActionDialog prompt={prompt} busy={acting} onDismiss={()=>setPrompt(null)}/></>
}
const base=StyleSheet.create({screen:{flex:1,backgroundColor:'#f5f7fa'},content:{padding:12,gap:8,paddingBottom:24},actions:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6},card:{padding:10,gap:6,borderRadius:14,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border},title:{fontSize:18,fontWeight:'800',color:mobileDesign.ink},kicker:{fontSize:10,fontWeight:'800',color:mobileDesign.emerald},status:{fontSize:14,fontWeight:'700',color:mobileDesign.emerald},muted:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},reference:{fontSize:12,lineHeight:18,color:mobileDesign.ink},line:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:8,borderTopWidth:1,borderColor:mobileDesign.border,paddingTop:8},item:{fontSize:13,fontWeight:'700',color:mobileDesign.ink},total:{fontSize:17,fontWeight:'800',color:mobileDesign.emerald},progress:{flexDirection:'row',gap:4,marginTop:6},step:{flex:1,gap:4},track:{height:5,borderRadius:3,backgroundColor:mobileDesign.border},done:{backgroundColor:mobileDesign.emerald},stepText:{fontSize:11,color:mobileDesign.inkMuted,textAlign:'center'}})
