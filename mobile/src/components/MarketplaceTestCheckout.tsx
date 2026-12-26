import {useCallback,useRef,useState} from 'react'
import {AppState,Linking,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api,formatMinor} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {PremiumButton,mobileDesign} from '../ui/PremiumUI'
import {ActionDialog,type ActionPrompt} from './ActionDialog'
import {testCheckoutStatus,testCheckoutUrl,testCheckoutVerified,testCheckoutLabel,type TestCheckoutStatus} from '../lib/marketplace-test-checkout'

export function MarketplaceTestCheckout({id,owner}:{id:string;owner:string}){
 const s=useAdaptiveStyles(base)
 const [data,setData]=useState<TestCheckoutStatus|null>(null),[url,setUrl]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[revision,setRevision]=useState(0),[prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const active=useRef(false),lock=useRef(false),generation=useRef(0)
 useFocusEffect(useCallback(()=>{
  let alive=true
  const refresh=()=>{
   active.current=AppState.currentState==='active'
   const rev=++generation.current
   setUrl(null);setData(null);setPrompt(null)
   if(active.current)void api.marketplace.testCheckoutStatus(id,owner).then(raw=>{if(alive&&active.current&&rev===generation.current)setData(testCheckoutStatus(raw))}).catch(()=>{})
  }
  refresh();const sub=AppState.addEventListener('change',refresh)
  return()=>{alive=false;active.current=false;generation.current++;sub.remove();setUrl(null);setPrompt(null)}
 },[id,owner,revision]))
 const act=async(action:'INITIALIZE'|'VERIFY')=>{
  if(!data||lock.current||!active.current||!(action==='INITIALIZE'?data.canInitialize:data.canVerify))return
  lock.current=true;setBusy(true);setMessage('');setUrl(null);setPrompt(null);const rev=generation.current
  const current=()=>active.current&&rev===generation.current&&AppState.currentState==='active'
  try{
   const raw=await api.marketplace.testCheckoutAction(id,owner,data.totalMinor,action)
   if(!current())return
   if(action==='INITIALIZE'){const link=testCheckoutUrl(raw);if(!link)throw Error('Invalid test checkout response.');setUrl(link);setMessage('Test checkout prepared. Open the secure provider page.')}
   else{if(!testCheckoutVerified(raw))throw Error('Collection verification incomplete.');setMessage('Test collection verified. Settlement and fulfilment remain disabled.');setRevision(v=>v+1)}
  }catch{if(current())setMessage('Test checkout not confirmed. Refresh status before taking another action.')}
  finally{lock.current=false;if(active.current)setBusy(false)}
 }
 if(!data)return null
 return <View style={s.card}>
  <Text accessibilityRole="header" style={s.heading}>Private Paystack certification</Text>
  <Text style={s.note}>TEST ONLY · {formatMinor(data.totalMinor,'GHS')}. No real sale or settlement.</Text>
  <Text style={s.note}>{testCheckoutLabel(data.state)}</Text>
  {data.canInitialize&&!url&&<PremiumButton disabled={busy} label="Prepare test checkout" onPress={()=>setPrompt({title:'Open Paystack test checkout?',description:'Test amount '+formatMinor(data.totalMinor,'GHS')+'. Use only provider test payment details. No real payment, order, fulfilment or settlement is authorized.',confirmLabel:'Prepare test checkout',onConfirm:()=>void act('INITIALIZE')})}/>}
  {data.canInitialize&&url&&<PremiumButton disabled={busy} label="Open Paystack test checkout" onPress={()=>{if(active.current)void Linking.openURL(url).catch(()=>setMessage('Unable to open provider test checkout.'))}}/>}
  {data.canVerify&&<PremiumButton secondary disabled={busy} label="Verify test collection" onPress={()=>void act('VERIFY')}/>}
  <PremiumButton secondary disabled={busy} label="Refresh test status" onPress={()=>setRevision(v=>v+1)}/>
  {message&&<Text accessibilityLiveRegion="polite" style={s.note}>{message}</Text>}
  <ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/>
 </View>
}
const base=StyleSheet.create({card:{padding:10,gap:8,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,backgroundColor:'#fff'},heading:{fontSize:15,fontWeight:'800',color:mobileDesign.ink},note:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted}})
