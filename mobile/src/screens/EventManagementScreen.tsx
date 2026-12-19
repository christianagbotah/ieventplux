import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useCallback,useEffect,useRef,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {ActivityIndicator,Image,RefreshControl,ScrollView,Text,View,Pressable,useWindowDimensions} from 'react-native'
import {api,absoluteUrl,formatMinor,type EventDetail,type Membership} from '../api/client'
import {useSession} from '../store/session'
import {canManageNativeEvent} from '../lib/organizer-event-form'
import {managementPages,verifyManagementPage} from '../lib/event-management-pages'
import {pickNativeImageAsset,nativeImageForm,type NativeImageAsset} from '../lib/native-image-picker'
import {CoverFrameEditor} from '../components/CoverFrameEditor'
import type {CoverFrame} from '../lib/cover-frame'
import {sellerPriceMinor} from '../lib/seller-creation-policy'
import {PremiumBackdrop,PremiumButton,LabelPill,SectionHeading,mobileDesign} from '../ui/PremiumUI'
import {StudioField,StudioFeedback,studioStyles} from '../ui/StudioForm'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import type {EventManagementScreenProps} from '../navigation'
type Stats=Awaited<ReturnType<typeof api.organizer.eventStats>>
type Orders=Awaited<ReturnType<typeof api.organizer.eventOrders>>
type Attendees=Awaited<ReturnType<typeof api.organizer.eventAttendees>>
export default function EventManagementScreen(props:EventManagementScreenProps){
 const s=useAdaptiveStyles(studioStyles);
const {user,status}=useSession();return status==='authenticated'&&user?<Management key={user.id+':'+props.route.params.orgId+':'+props.route.params.eventId} owner={user.id} {...props}/>:<View style={s.content}><Text style={s.title}>Sign in to manage your events.</Text><PremiumButton label="Sign in" onPress={()=>props.navigation.navigate('Login',{returnTo:'OrganizerStudio'})}/></View>}
function Management({navigation,route,owner}:EventManagementScreenProps&{owner:string}){
 const s=useAdaptiveStyles(studioStyles);

 const {width,fontScale}=useWindowDimensions()
 const actionWidth=width<340||fontScale>1.25?'100%':'48%' as const
 const {eventId,orgId}=route.params
 const [event,setEvent]=useState<EventDetail|null>(null),[org,setOrg]=useState<Membership|null>(null),[stats,setStats]=useState<Stats|null>(null),[orders,setOrders]=useState<Orders|null>(null),[attendees,setAttendees]=useState<Attendees|null>(null),[pages,setPages]=useState({orders:1,attendees:1}),[tab,setTab]=useState<'tickets'|'orders'|'attendees'>('tickets'),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[form,setForm]=useState(false),[prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const [name,setName]=useState(''),[price,setPrice]=useState('0'),[quota,setQuota]=useState('100'),[limit,setLimit]=useState('4'),[kind,setKind]=useState<'PHYSICAL'|'VIRTUAL'|'HYBRID'>('PHYSICAL')
 const [coverAsset,setCoverAsset]=useState<NativeImageAsset|null>(null)
 const active=useRef(false),generation=useRef(0),locked=useRef(false),scroll=useRef<ScrollView>(null)
 const canOrders=!!org&&['OWNER','ADMIN','EVENT_MANAGER','FINANCE','ANALYST'].includes(org.role),canAttendees=!!org&&['OWNER','ADMIN','EVENT_MANAGER','CHECKIN_STAFF'].includes(org.role),canEdit=!!org&&canManageNativeEvent(org.role)
 const load=useCallback(async(requested={orders:1,attendees:1})=>{
  const id=++generation.current
  setLoading(true);setError('');setEvent(null);setOrg(null);setStats(null);setOrders(null);setAttendees(null)
  try{
   const groups=await api.organizer.memberships()
   const member=groups.items.find(x=>x.orgId===orgId)
   if(!member)throw Error('This account cannot manage the selected organization.')
   const result=await api.events.get(eventId)
   if(result.event.org.id!==orgId)throw Error('This event belongs to another organization.')
   if(!active.current||generation.current!==id)return
   const canOrder=['OWNER','ADMIN','EVENT_MANAGER','FINANCE','ANALYST'].includes(member.role)
   const canAttend=['OWNER','ADMIN','EVENT_MANAGER','CHECKIN_STAFF'].includes(member.role)
   const [summary,orderRows,attendeeRows]=await Promise.all([
    canOrder?api.organizer.eventStats(eventId,owner):null,
    canOrder?api.organizer.eventOrders(eventId,requested.orders,owner):null,
    canAttend?api.organizer.eventAttendees(eventId,requested.attendees,owner):null
   ])
   if(!active.current||generation.current!==id)return
   if(orderRows)verifyManagementPage(orderRows,requested.orders)
   if(attendeeRows)verifyManagementPage(attendeeRows,requested.attendees)
   setEvent(result.event);setOrg(member);setStats(summary);setOrders(orderRows);setAttendees(attendeeRows);setPages(requested)
   setTab(prev=>prev==='orders'&&!canOrder||prev==='attendees'&&!canAttend?'tickets':prev)
  }catch(e){
   if(active.current&&generation.current===id)setError(e instanceof Error?e.message:'Unable to load event management.')
  }finally{if(active.current&&generation.current===id)setLoading(false)}
 },[eventId,orgId,owner])
 useFocusEffect(useCallback(()=>{active.current=true;void load();return()=>{active.current=false;generation.current++}},[load]))
 // Navigation requests are merely a tab preference, never permission.
 // Wait until membership and event identity have actually been validated.
 const requestedTab=route.params.initialTab
 useEffect(()=>{
  if(!requestedTab||!org||!event)return
  if(requestedTab==='orders'&&canOrders)setTab('orders')
  else setError('Your current organization role cannot view event orders.')
  navigation.setParams({initialTab:undefined})
 },[requestedTab,org,event,canOrders,navigation])
 const fail=(m:string)=>setError(m)
 async function act(fn:()=>Promise<unknown>,message:string,after?:()=>void){if(locked.current||!active.current)return;locked.current=true;setBusy(true);setError('');setNotice('');try{await fn();if(active.current){after?.();setNotice(message);await load(pages)}}catch(e){if(active.current)fail(e instanceof Error?e.message:'Could not complete the action.')}finally{locked.current=false;setBusy(false);setPrompt(null)}}
 async function artwork(){
  if(locked.current||!active.current||!canEdit)return
  locked.current=true;setBusy(true);setError('');setNotice('')
  try{const asset=await pickNativeImageAsset();if(asset&&active.current)setCoverAsset(asset)}catch(e){if(active.current)fail(e instanceof Error?e.message:'Could not open event artwork.')}finally{locked.current=false;setBusy(false)}
 }
 async function saveArtwork(frame:CoverFrame){
  if(locked.current||!active.current||!canEdit||!coverAsset)return
  locked.current=true;setBusy(true);setError('');setNotice('')
  try{const form=nativeImageForm(coverAsset);form.append('eventId',eventId);form.append('orgId',orgId);form.append('kind','POSTER');form.append('expectedUserId',owner);form.append('coverCrop',JSON.stringify(frame));const result=await api.organizer.uploadEventArtwork(form);if(!active.current)return;if(result.coverCropApplied!==true)throw Error('Cover cropping is not available on this server. The existing cover has not changed.');await api.organizer.editDetails(eventId,{coverImageUrl:result.asset.url});if(active.current){setCoverAsset(null);setNotice('Event cover artwork updated.');await load(pages)}}catch(e){if(active.current){setCoverAsset(null);fail(e instanceof Error?e.message:'Could not save event artwork.')}}finally{locked.current=false;setBusy(false)}
 }
 function createTicket(){const amount=price.trim()==='0'||price.trim()==='0.00'?0:sellerPriceMinor(price),q=Number(quota),cap=Number(limit);if(name.trim().length<2||amount===null||! /^\d+$/.test(quota)||!Number.isSafeInteger(q)||q<0||q>1000000||! /^\d+$/.test(limit)||cap<1||cap>10){fail('Enter a ticket name, valid price, quota and a limit of 1–10 per buyer.');return}setPrompt({title:'Create ticket type?',description:'This creates a ticket tier. The server enforces organizer verification and sales rules.',confirmLabel:'Create ticket',onConfirm:()=>void act(()=>api.organizer.createTicketType(eventId,{name:name.trim(),priceMinor:amount,quota:q,perBuyerLimit:cap,kind}),'Ticket type created.',()=>{setForm(false);setName('')})})}
 return <><ScrollView ref={scroll} style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={()=>void load(pages)}/>}><View style={[s.hero,{padding:10,gap:4}]}><PremiumBackdrop mode="midnight"/><Text style={s.heading}>{event?.title??'Event workspace'}</Text><Text style={s.sub}>{org?.orgName??'Manage attendance, ticket sales and publication.'}</Text>{event?<LabelPill label={event.status}/>:null}</View><StudioFeedback onDismiss={()=>{setError('');setNotice('')}} error={error} notice={notice} blocked={!!prompt}/>{loading&&!event?<ActivityIndicator color={mobileDesign.emerald}/>:null}{!loading&&!event?<PremiumButton label="Retry loading event" secondary onPress={()=>void load(pages)}/>:null}{event&&org?<>
 {canEdit?<View style={s.card}><Text style={s.title}>Event actions</Text>{event.coverImageUrl&&absoluteUrl(event.coverImageUrl)?<Image accessibilityLabel="Event cover artwork" source={{uri:absoluteUrl(event.coverImageUrl)!}} style={{width:'100%',height:112,borderRadius:10}} resizeMode="cover"/>:null}<View style={compactActions}><Pressable accessibilityRole="button" accessibilityLabel="Change event cover" disabled={busy} onPress={()=>void artwork()} style={({pressed})=>[s.card,{width:actionWidth,minHeight:76,padding:10,gap:3,opacity:pressed ? .75 : 1}]}><Text style={s.title}>Cover artwork ›</Text><Text style={s.muted}>Adjust event artwork</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Awards & competitions" onPress={()=>navigation.navigate('AwardsStudio',{eventId,eventTitle:event.title})} style={({pressed})=>[s.card,{width:actionWidth,minHeight:76,padding:10,gap:3,opacity:pressed?.75:1}]}><Text style={s.title}>Awards & competitions ›</Text><Text style={s.muted}>Manage contests</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Programme, speakers & files" onPress={()=>navigation.navigate('EventProgramme',{eventId,orgId})} style={({pressed})=>[s.card,{width:actionWidth,minHeight:76,padding:10,gap:3,opacity:pressed?.75:1}]}><Text style={s.title}>Programme & speakers ›</Text><Text style={s.muted}>Schedule and event files</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Edit event details" onPress={()=>navigation.navigate('EventEditor',{orgId,eventId})} style={({pressed})=>[s.card,{width:actionWidth,minHeight:76,padding:10,gap:3,opacity:pressed?.75:1}]}><Text style={s.title}>Edit event details ›</Text><Text style={s.muted}>Update event information</Text></Pressable></View>{['DRAFT','SCHEDULED','POSTPONED'].includes(event.status)?<PremiumButton label="Publish event" disabled={busy} onPress={()=>setPrompt({title:'Publish this event?',description:'The event will become available according to its visibility. The server checks subscription and verification requirements.',confirmLabel:'Publish',onConfirm:()=>void act(()=>api.organizer.publishEvent(eventId),'Event published.')})}/>:null}</View>:null}
 {stats?<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{[{title:'Tickets issued',value:stats.ticketsSold},{title:'Checked in',value:stats.checkedIn},{title:'Paid orders',value:stats.paidOrders},{title:'Gross ticket sales',value:formatMinor(stats.grossMinor,'GHS')}].map(x=><View key={x.title} style={[s.card,{width:'48%'}]}><Text style={{fontSize:19,fontWeight:'800',color:s.title.color}}>{x.value}</Text><Text style={s.muted}>{x.title}</Text></View>)}</View>:null}
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{([{key:'tickets',title:'Tickets',allowed:true},{key:'orders',title:'Orders',allowed:canOrders},{key:'attendees',title:'Attendees',allowed:canAttendees}] as const).filter(x=>x.allowed).map(x=><Pressable accessibilityRole="tab" accessibilityState={{selected:tab===x.key}} key={x.key} onPress={()=>setTab(x.key)} style={{paddingHorizontal:10,paddingVertical:6,minHeight:44,justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:s.card.borderColor??mobileDesign.border,backgroundColor:tab===x.key?mobileDesign.emerald:s.card.backgroundColor}}><Text style={{color:tab===x.key?'#fff':s.title.color,fontWeight:'700'}}>{x.title}</Text></Pressable>)}</View>
 {tab==='tickets'?<><SectionHeading title="Ticket tiers"/>{canEdit?<PremiumButton label={form?'Close ticket form':'+ Add ticket type'} secondary={form} onPress={()=>setForm(v=>!v)} disabled={busy}/>:null}{form&&canEdit?<View style={s.card}><StudioField label="Ticket name" value={name} onChangeText={setName} maxLength={80}/><StudioField label="Ticket price (₵)" hint="Enter 0 for free registration" value={price} onChangeText={setPrice} keyboardType="decimal-pad"/><StudioField label="Quota" hint="0 means unlimited under the existing policy" value={quota} onChangeText={setQuota} keyboardType="number-pad"/><StudioField label="Maximum tickets per buyer" value={limit} onChangeText={setLimit} keyboardType="number-pad"/><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['PHYSICAL','VIRTUAL','HYBRID'] as const).map(k=><Pressable key={k} accessibilityRole="button" accessibilityState={{selected:kind===k}} onPress={()=>setKind(k)} style={{paddingHorizontal:10,paddingVertical:6,minHeight:44,justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:s.card.borderColor??mobileDesign.border,backgroundColor:kind===k?mobileDesign.emerald:s.card.backgroundColor}}><Text style={{color:kind===k?'#fff':s.title.color,fontWeight:'700'}}>{k}</Text></Pressable>)}</View><PremiumButton label="Create ticket tier" disabled={busy} onPress={createTicket}/></View>:null}{!event.ticketTypes.length?<Text style={s.muted}>No ticket tiers yet.</Text>:null}{event.ticketTypes.map(t=><View key={t.id} style={s.card}><Text style={s.title}>{t.name}</Text><Text style={s.muted}>{formatMinor(t.priceMinor,t.currency)} · {t.soldCount} sold · {t.quota||'Unlimited'} quota</Text></View>)}</>:null}
 {tab==='orders'&&canOrders&&orders?<><SectionHeading title="Orders" subtitle={orders.total+' total orders'}/>{orders.items.map(o=><View key={o.id} style={s.card}><View style={s.row}><View style={{flex:1}}><Text style={s.title}>{o.buyerName}</Text><Text style={s.muted}>{o.reference}</Text></View><LabelPill label={o.status} tone={o.status==='PAID'?'mint':'light'}/></View><Text style={s.muted}>{formatMinor(o.totalMinor,o.currency)}</Text></View>)}{!orders.items.length?<Text style={s.muted}>No orders yet.</Text>:null}<Pager total={orders.total} page={pages.orders} load={n=>load(managementPages(pages,'orders',n))} busy={loading||busy}/></>:null}
 {tab==='attendees'&&canAttendees&&attendees?<><SectionHeading title="Attendees" subtitle={attendees.total+' tickets'}/><PremiumButton label="Open check-in scanner" onPress={()=>navigation.navigate('Checkin',{eventId})}/>{attendees.items.map(a=><View key={a.id} style={s.card}><View style={s.row}><View style={{flex:1}}><Text style={s.title}>{a.holderName}</Text><Text style={s.muted}>{a.ticketType} · {a.code}</Text></View><LabelPill label={a.status} tone={a.status==='CHECKED_IN'?'mint':'light'}/></View></View>)}{!attendees.items.length?<Text style={s.muted}>No attendee tickets yet.</Text>:null}<Pager total={attendees.total} page={pages.attendees} load={n=>load(managementPages(pages,'attendees',n))} busy={loading||busy}/></>:null}
 </>:null}</ScrollView><ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/>{coverAsset?<CoverFrameEditor key={coverAsset.uri} uri={coverAsset.uri} busy={busy} onCancel={()=>setCoverAsset(null)} onApply={frame=>void saveArtwork(frame)}/>:null}</>
}
function Pager({total,page,load,busy}:{total:number;page:number;load:(n:number)=>Promise<void>;busy:boolean}){
 const s=useAdaptiveStyles(studioStyles);
return <View style={s.row}><PremiumButton label="Previous" secondary wide disabled={busy||page<=1} onPress={()=>void load(page-1)}/><Text style={s.muted}>{page} / {Math.max(1,Math.ceil(total/25))}</Text><PremiumButton label="Next" secondary wide disabled={busy||page*25>=total} onPress={()=>void load(page+1)}/></View>}

const compactActions={flexDirection:'row',flexWrap:'wrap',alignItems:'stretch',gap:8} as const
