import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useCallback,useEffect,useRef,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import {subscribeActivity} from '../lib/activity-signal'
import {nextOrderCursor} from '../lib/order-history'
import {Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,type ServiceEnquiry,type ServiceEnquiryOption} from '../api/client'
import {useSession} from '../store/session'
import {PrivateEnquiryLocation} from '../components/PrivateEnquiryLocation'
import {ServiceAppointments} from '../components/ServiceAppointments'
import {PremiumBackdrop,mobileDesign,SectionHeading} from '../ui/PremiumUI'
const serviceLabel=(category:string)=>category.toLowerCase().replace(/_/g,' ').replace(/(^| )\w/g,c=>c.toUpperCase())
const minor=(s:string)=>/^\d{1,7}(\.\d{1,2})?$/.test(s)?Math.round(Number(s)*100):0
const money=(n:number)=>'₵'+(n/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})
type Props=NativeStackScreenProps<RootStackParamList,'ServiceEnquiries'>
export default function ServiceEnquiriesScreen(props:Props){
 const {user,status}=useSession()
 const styles=useAdaptiveStyles(baseStyles)
 if(status==='restoring')return <Text style={styles.body}>Checking your account…</Text>
 if(!user||status!=='authenticated')return <View style={styles.content}><Text style={styles.body}>Sign in to manage enquiries.</Text><Pressable accessibilityRole="button" style={styles.button} onPress={()=>props.navigation.navigate('Login',{returnTo:'ServiceEnquiries',serviceProviderId:props.route.params?.providerId})}><Text style={styles.buttonText}>Sign in</Text></Pressable></View>
 return <Workspace key={user.id} owner={user.id} {...props}/>
}
function Workspace({route,navigation,owner}:Props&{owner:string}){
 const styles=useAdaptiveStyles(baseStyles)

 const providerId=route.params?.providerId??''
 const [options,setOptions]=useState<{anchor:string;items:ServiceEnquiryOption[]}|null>(null),[serviceId,setServiceId]=useState(''),[optionsError,setOptionsError]=useState(''),[optionReload,setOptionReload]=useState(0),[expanded,setExpanded]=useState(false)
 const [items,setItems]=useState<ServiceEnquiry[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const [description,setDescription]=useState(''),[community,setCommunity]=useState(''),[selected,setSelected]=useState(''),[price,setPrice]=useState(''),[note,setNote]=useState('')
 const retry=useRef(new Map<string,string>()),active=useRef(false),generation=useRef(0),lock=useRef(false)
 const [prompt,setPrompt]=useState<ActionPrompt|null>(null),[ready,setReady]=useState(false),[error,setError]=useState('')
 const [pages,setPages]=useState<string[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null),[pageBusy,setPageBusy]=useState(false)
 const pageRef=useRef<string[]>([]),pageLock=useRef(false)
 const refresh=useCallback(async(requested?:string[])=>{
  if(pageLock.current)return
  pageLock.current=true;setPageBusy(true)
  const rev=++generation.current,target=requested??pageRef.current,before=target.at(-1)??null
  try{const result=await api.serviceEnquiries.list(owner,before);if(active.current&&rev===generation.current){const next=nextOrderCursor(result,before);pageRef.current=target;setPages(target);setNextCursor(next);setItems(result.items);setReady(true);setError('')}}
  catch(e){if(active.current&&rev===generation.current){setItems([]);setReady(false);setNextCursor(null);setError(e instanceof Error?e.message:'Enquiries unavailable')}}
  finally{pageLock.current=false;if(active.current&&rev===generation.current)setPageBusy(false)}
 },[owner])
 useFocusEffect(useCallback(()=>{active.current=true;void refresh();const stop=subscribeActivity(owner,()=>{if(!lock.current)void refresh()});const timer=setInterval(()=>{if(!lock.current)void refresh()},15000);return()=>{active.current=false;generation.current++;stop();clearInterval(timer);setPrompt(null)}},[owner,refresh]))
 useFocusEffect(useCallback(()=>{
  let cancelled=false
  setOptions(null);setServiceId('');setOptionsError('');setExpanded(false)
  if(providerId)void api.serviceEnquiries.options(providerId,owner).then(r=>{
   if(!cancelled&&active.current){setOptions({anchor:providerId,items:r.items});setServiceId(r.items.some(x=>x.id===providerId)?providerId:'')}
  }).catch(e=>{if(!cancelled&&active.current)setOptionsError(e instanceof Error?e.message:'Available services could not be loaded.')})
  return()=>{cancelled=true}
 },[providerId,owner,optionReload]))
 const available=options?.anchor===providerId?options.items:[]
 const chosen=available.find(x=>x.id===serviceId)
 async function send(){
  if(lock.current||!active.current||!chosen)return
  lock.current=true
  const fingerprint=JSON.stringify([chosen.id,community.trim(),description.trim()])
  if(!retry.current.has(fingerprint))retry.current.set(fingerprint,'enquiry-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2))
  setBusy(true);setMessage('');setError('')
  try{await api.serviceEnquiries.create({providerId:chosen.id,community,description,requestKey:retry.current.get(fingerprint)!},owner);if(!active.current)return;retry.current.delete(fingerprint);setCommunity('');setDescription('');navigation.setParams({providerId:undefined,providerName:undefined});await refresh();if(active.current)setMessage('Enquiry sent. No payment or booking has been made.')}
  catch(e){if(active.current)setError(e instanceof Error?e.message:'Enquiry failed')}
  finally{lock.current=false;if(active.current)setBusy(false)}
 }
 function decide(id:string,action:string){
  if(lock.current||!active.current)return
  const body=action==='QUOTE'?{action,quoteMinor:minor(price),quoteNote:note}:{action}
  setPrompt({title:action==='QUOTE'?'Send this quotation?':action==='ACCEPT_QUOTE'?'Accept this non-binding quotation?':'Confirm enquiry decision?',description:action==='QUOTE'?'Review the price and scope. No payment or appointment is created.':'This changes the enquiry status only. No payment or appointment is created.',confirmLabel:'Confirm',onConfirm:()=>void(async()=>{
   if(lock.current||!active.current)return;lock.current=true;setBusy(true);setMessage('');setError('')
   try{const r=await api.serviceEnquiries.decide(id,body,owner);if(r.item.id!==id)throw Error('Unexpected enquiry response.');if(active.current){setSelected('');setPrice('');setNote('');await refresh();if(active.current)setMessage('Decision saved. No payment or booking.')}}catch(e){if(active.current)setError(e instanceof Error?e.message:'Decision failed')}finally{lock.current=false;if(active.current){setBusy(false);setPrompt(null)}}
  })()})
 }
 const button=(label:string,fn:()=>void,disabled=busy)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={fn} style={[styles.button,disabled&&{opacity:.45}]}><Text style={styles.buttonText}>{label}</Text></Pressable>
 return <><ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"><View style={styles.hero}><PremiumBackdrop mode="ocean"/><Text style={styles.title}>Service enquiries</Text><Text style={styles.heroBody}>Request a quote, review the scope and respond privately. Quotes expire after 24 hours; no booking or payment is activated.</Text></View>
 {!!message&&<Text accessibilityRole="summary" style={styles.body}>{message}</Text>}{!!error&&<Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
 <>
 {providerId&&<View style={styles.card}><Text style={styles.heading}>Request a quotation</Text><Text style={styles.body}>{route.params?.providerName||'Selected service provider'}</Text><TextInput style={styles.input} value={community} onChangeText={setCommunity} maxLength={100} placeholder="Community or town" accessibilityLabel="Community or town" placeholderTextColor={styles.body.color}/><Text style={styles.body}>Service needed</Text><Pressable accessibilityRole="button" accessibilityLabel="Select service needed" accessibilityState={{expanded,disabled:busy||!available.length}} disabled={busy||!available.length} style={styles.input} onPress={()=>setExpanded(v=>!v)}><Text style={styles.body}>{chosen?serviceLabel(chosen.category)+' · '+chosen.displayName:optionsError?'Services unavailable':options?.anchor!==providerId?'Loading available services…':'Select a service'} {expanded?'▴':'▾'}</Text></Pressable>{expanded&&available.map(o=><Pressable key={o.id} accessibilityRole="radio" accessibilityState={{checked:o.id===serviceId}} disabled={busy} style={[styles.input,o.id===serviceId&&{borderWidth:2}]} onPress={()=>{setServiceId(o.id);setExpanded(false)}}><Text style={styles.body}>{serviceLabel(o.category)} · {o.displayName}</Text></Pressable>)}{!!optionsError&&<><Text accessibilityRole="alert" style={styles.body}>{optionsError}</Text>{button('Retry services',()=>setOptionReload(n=>n+1))}</>}{options?.anchor===providerId&&!available.length&&<Text style={styles.body}>No eligible services are available for this provider.</Text>}{chosen&&<Text style={styles.body}>{chosen.community} · {chosen.availability==='AVAILABLE'?'Available now':'Availability not confirmed; quotations are asynchronous'}</Text>}<Text style={styles.body}>Describe the work</Text><TextInput multiline style={[styles.input,{minHeight:100,textAlignVertical:'top'}]} value={description} onChangeText={setDescription} maxLength={1000} placeholder="Describe the work needed" accessibilityLabel="Service description" placeholderTextColor={styles.body.color}/><Text style={styles.body}>Do not include private addresses, phone numbers, medical details or identity documents.</Text>{button('Send private enquiry',()=>void send(),busy||!chosen||community.trim().length<2||description.trim().length<10)}</View>}
 <SectionHeading title="Private enquiries" action="Refresh" onAction={()=>void refresh()}/>{ready&&items.length===0&&<Text style={styles.body}>{pages.length?'No enquiries on this page.':'No enquiries yet.'}</Text>}
 {items.map(r=><View key={r.id} style={styles.card}><Text style={styles.heading}>{r.role==='CUSTOMER'?r.provider.displayName:r.customer.displayName}</Text><Text style={styles.body}>{r.community} · {serviceLabel(r.provider.category)} · {r.status.toLowerCase().replace(/_/g,' ')}</Text><Text style={styles.body}>{r.description}</Text>{r.quoteMinor!==null&&<View style={styles.quote}><Text style={styles.heading}>{money(r.quoteMinor)}</Text><Text style={styles.body}>{r.quoteNote}</Text><Text style={styles.body}>Expires: {r.quoteExpiresAt?new Date(r.quoteExpiresAt).toLocaleString():'Unknown'}</Text></View>}
 {r.status==='QUOTE_ACCEPTED'&&<PrivateEnquiryLocation key={owner+':'+r.id} id={r.id} owner={owner} role={r.role}/>}
 {r.role==='PROVIDER'&&r.status==='REQUESTED'&&(selected===r.id?<><TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" accessibilityLabel="Quoted price in Ghana cedis" placeholder="Price (₵)" placeholderTextColor={styles.body.color} style={styles.input}/><TextInput value={note} onChangeText={setNote} maxLength={500} multiline accessibilityLabel="Quotation scope" placeholder="What the price includes" placeholderTextColor={styles.body.color} style={styles.input}/>{button('Send quotation',()=>void decide(r.id,'QUOTE'),busy||minor(price)<1||minor(price)>100000000||note.trim().length<2)}</>:<>{button('Prepare quotation',()=>{setSelected(r.id);setPrice('');setNote('')})}{button('Decline enquiry',()=>void decide(r.id,'DECLINE'))}</>)}
 {r.role==='CUSTOMER'&&r.status==='QUOTED'&&<>{button('Accept quote (non-binding)',()=>void decide(r.id,'ACCEPT_QUOTE'),busy||!r.quoteExpiresAt||Date.parse(r.quoteExpiresAt)<=Date.now())}{button('Decline quote',()=>void decide(r.id,'DECLINE_QUOTE'))}</>}
 {r.role==='CUSTOMER'&&['REQUESTED','QUOTED'].includes(r.status)&&button('Withdraw enquiry',()=>void decide(r.id,'WITHDRAW'))}</View>)}<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
 {pages.length>0&&button('Newer enquiries',()=>void refresh(pages.slice(0,-1)),pageBusy||busy)}
 <Text accessibilityLiveRegion="polite" style={styles.body}>Page {pages.length+1}</Text>
 {nextCursor&&button('Older enquiries',()=>void refresh([...pages,nextCursor]),pageBusy||busy)}
 {pages.length>0&&button('Latest enquiries',()=>void refresh([]),pageBusy||busy)}
 </View><Text style={styles.body}>Appointment choices use accepted quotations on this page.</Text><ServiceAppointments key={owner} owner={owner} enquiries={items}/></></ScrollView><ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/></>
}
const baseStyles=StyleSheet.create({screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24,gap:8},hero:{backgroundColor:mobileDesign.forest,borderRadius:24,overflow:'hidden',padding:12,gap:6},title:{color:'#fff',fontSize:21,fontWeight:'900'},heroBody:{color:'#ddf5ed',fontSize:14,lineHeight:22},card:{backgroundColor:'#fff',borderColor:'#d8e5e0',borderWidth:1,borderRadius:12,padding:10,gap:8},heading:{color:'#16382f',fontSize:17,fontWeight:'800'},body:{fontSize:14,color:'#23473b',lineHeight:21},quote:{backgroundColor:'#edf4f1',borderRadius:10,padding:8,gap:4},input:{color:'#16382f',borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,padding:12,minHeight:48},button:{alignSelf:'flex-start',backgroundColor:'#146b50',borderRadius:22,paddingHorizontal:12,paddingVertical:7,minHeight:44,justifyContent:'center'},buttonText:{color:'#fff',fontSize:14,fontWeight:'700'}})
