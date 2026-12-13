import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useCallback,useRef,useState} from 'react'
import {ActivityIndicator,AppState,FlatList,Pressable,RefreshControl,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api,ApiClientError,formatDateTime,type NotificationItem} from '../api/client'
import {useSession} from '../store/session'
import {invalidateActivity,subscribeActivity} from '../lib/activity-signal'
import {alertDestination,mergeAlerts,nextAlertCursor} from '../lib/notification-inbox'
import {FeedbackDialog} from '../components/FeedbackDialog'
import {TileGlyph,mobileDesign} from '../ui/PremiumUI'
import type {NotificationsScreenProps} from '../navigation'

const errorMessage=(err:unknown)=>err instanceof ApiClientError?err.message:'Unable to connect. Try again.'
export default function NotificationsScreen(props:NotificationsScreenProps){
 const styles=useAdaptiveStyles(baseStyles)
 const {status,user}=useSession()
 if(status!=='authenticated'||!user)return <View style={styles.center}>
   <Text style={styles.heading}>Sign in to see your notifications</Text>
   <Pressable style={styles.primary} accessibilityRole="button" onPress={()=>props.navigation.navigate('Login',{returnTo:'Notifications'})}><Text style={styles.primaryText}>Sign in</Text></Pressable>
 </View>
 // Account switch unmounts the previous private inbox. Never cache its contents.
 return <Inbox key={user.id} {...props}/>
}
function Inbox({navigation}:NotificationsScreenProps){
 const styles=useAdaptiveStyles(baseStyles)
 const {user}=useSession()
 const [rows,setRows]=useState<NotificationItem[]>([])
 const [unread,setUnread]=useState(0)
 const [nextCursor,setNextCursor]=useState<string|null>(null)
 const [showingOlder,setShowingOlder]=useState(false)
 const [loaded,setLoaded]=useState(false)
 const [loading,setLoading]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState(''),[actionError,setActionError]=useState(''),[notice,setNotice]=useState('')
 const revision=useRef(0)
 const showingOlderRef=useRef(false)
 const locked=useRef(false)
 const load=useCallback(async(before:string|null=null)=>{
  if(locked.current||!user?.id)return
  locked.current=true
  const current=++revision.current
  setLoading(true);setError('')
  try{
   const result=await api.notifications.list(before,user.id)
   if(current!==revision.current)return
   const next=nextAlertCursor(result,before)
   setRows(previous=>before===null?result.items:mergeAlerts(previous,result.items))
   setUnread(result.unread);setNextCursor(next);showingOlderRef.current=before!==null;setShowingOlder(before!==null);setLoaded(true)
  }catch(err){
   if(current===revision.current)setError(errorMessage(err))
  }finally{
   if(current===revision.current){setLoading(false);locked.current=false}
  }
 },[user?.id])
 useFocusEffect(useCallback(()=>{
  locked.current=false;setBusy(false);void load()
  const refresh=()=>{if(AppState.currentState==='active'&&!showingOlderRef.current&&!locked.current)void load()}
  const unsubscribe=user?.id?subscribeActivity(user.id,refresh):()=>{}
  const timer=setInterval(refresh,8000)
  return()=>{unsubscribe();clearInterval(timer);revision.current++;locked.current=false}
 },[load,user?.id]))
 const mark=async(row?:NotificationItem)=>{
  if(locked.current||!user?.id)return
  locked.current=true;setBusy(true);setActionError('');setNotice('')
  const current=++revision.current
  let navigateAfter=false
  try{
   if(!row||!row.readAt){
    const result=row?await api.notifications.mark(row.id,user.id):await api.notifications.markAll(user.id)
    if(!result.ok)throw new Error('Read acknowledgement failed')
    if(current!==revision.current)return
    // Only a successful server acknowledgement changes the local read state.
    const readAt=new Date().toISOString()
    setRows(previous=>previous.map(item=>(!row||item.id===row.id)&&!item.readAt?{...item,readAt}:item))
    setUnread(result.unread);invalidateActivity(user.id);if(!row)setNotice('All notifications marked as read.')
   }
   navigateAfter=true
  }catch(err){if(current===revision.current)setActionError(errorMessage(err))}
  finally{
   if(current===revision.current){locked.current=false;setBusy(false)}
  }
  if(!navigateAfter||current!==revision.current)return
  const target=alertDestination(row?.link)
  if(target?.screen==='ServiceEnquiries')navigation.navigate('ServiceEnquiries')
  else if(target?.screen==='EventManagement')navigation.navigate('EventManagement',{eventId:target.eventId,orgId:target.orgId,initialTab:target.initialTab})
  else if(target?.screen==='Broadcast')navigation.navigate('Broadcast',{broadcastId:target.broadcastId})
  else if(target?.screen==='EventDetail')navigation.navigate('EventDetail',{eventId:target.eventId})
  else if(target?.screen==='PersonalMeetings')navigation.navigate('PersonalMeetings',{meetingId:target.meetingId})
  else if(target?.screen==='MyTickets')navigation.navigate('MyTickets',{segment:target.segment,receiptRef:target.receiptRef,orderRef:undefined})
  else if(target?.screen==='DirectMessages')navigation.navigate('DirectMessages',{id:target.id})
  else if(target?.screen==='PurchaseRequests')navigation.navigate('PurchaseRequests',{id:target.id})
  else if(target?.screen==='MarketplaceStore')navigation.navigate('MarketplaceStore',{slug:target.slug})
  else void load()
 }
 return <View style={styles.screen}><FeedbackDialog error={actionError} notice={notice} onDismiss={()=>{setActionError('');setNotice('')}}/><FlatList style={styles.screen} contentContainerStyle={styles.content} data={rows} keyExtractor={item=>item.id}
  refreshControl={<RefreshControl refreshing={loading} onRefresh={()=>void load()} tintColor={mobileDesign.emerald}/>}
  ListHeaderComponent={<View style={styles.header}>
   <View style={styles.headerRow}><View style={styles.summary}><Text style={styles.heading}>{unread} unread</Text><Text style={styles.count}>Your activity</Text></View>
    <Pressable disabled={busy||loading||unread===0} accessibilityRole="button" accessibilityState={{disabled:busy||loading||unread===0}} onPress={()=>void mark()} style={[styles.secondary,(busy||loading||unread===0)&&styles.disabled]}><Text style={styles.secondaryText}>Mark all read</Text></Pressable>
   </View>
   {showingOlder?<Pressable accessibilityRole="button" disabled={busy||loading} onPress={()=>void load()} style={styles.secondary}><Text style={styles.secondaryText}>Back to latest</Text></Pressable>:null}
   {error?<View style={styles.errorBox}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={()=>void load()} disabled={busy||loading} style={styles.secondary}><Text style={styles.secondaryText}>Try again</Text></Pressable></View>:null}
  </View>}
  ListEmptyComponent={loading&&!loaded?<ActivityIndicator style={{marginTop:28}} color={mobileDesign.emerald}/>:loaded&&!error?<View style={styles.empty}><Text style={styles.heading}>You're all caught up</Text><Text style={styles.body}>Reminders, ticket updates and event alerts appear here.</Text></View>:null}
  renderItem={({item})=>{
   const target=alertDestination(item.link)
   const actionable=!item.readAt||!!target
   return <Pressable accessibilityRole={actionable?'button':undefined} accessibilityLabel={item.title+(item.readAt?'':', unread')} accessibilityState={{disabled:busy||loading||!actionable}}
    disabled={busy||loading||!actionable} onPress={()=>void mark(item)} style={({pressed})=>[styles.card,!item.readAt&&styles.unread,pressed&&{opacity:.75}]}>
    <TileGlyph kind={target?.screen==='MyTickets'?'ticket':target?.screen==='MarketplaceStore'||target?.screen==='PurchaseRequests'?'store':target?.screen==='EventDetail'||target?.screen==='EventManagement'||target?.screen==='PersonalMeetings'?'event':'spark'} size={30}/>
    {!item.readAt&&<View style={styles.dot}/>}
    <View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.body}>{item.body}</Text><Text style={styles.meta}>{formatDateTime(item.createdAt)}</Text>
     {target?<Text style={styles.link}>{target.screen==='PersonalMeetings'?(target.meetingId?'Open meeting ›':'Review invitation ›'):target.screen==='EventManagement'?'View event orders ›':target.screen==='Broadcast'?'Open broadcast ›':target.screen==='EventDetail'?'View event ›':target.screen==='ServiceEnquiries'?'Open service workspace ›':target.screen==='PurchaseRequests'?'View request details ›':target.screen==='MarketplaceStore'?'View storefront ›':target.screen==='DirectMessages'?'Open conversation ›':target.screen==='MyTickets'&&target.receiptRef?'View order receipt ›':'Open wallet ›'}</Text>:!item.readAt?<Text style={styles.link}>Mark read</Text>:null}
    </View>
   </Pressable>
  }}
  ListFooterComponent={nextCursor?<Pressable accessibilityRole="button" disabled={busy||loading} onPress={()=>void load(nextCursor)} style={styles.secondary}><Text style={styles.secondaryText}>{loading?'Loading…':'Load more'}</Text></Pressable>:null}
 /></View>
}
const baseStyles=StyleSheet.create({
 screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24},
 center:{flex:1,padding:20,justifyContent:'center',gap:14,backgroundColor:mobileDesign.canvas},
 header:{marginBottom:10,gap:6},summary:{flex:1,minWidth:120,gap:3},headerRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8},
 count:{fontSize:13,fontWeight:'600',color:mobileDesign.inkMuted},heading:{fontSize:18,fontWeight:'700',color:mobileDesign.ink},
 card:{flexDirection:'row',alignItems:'flex-start',gap:8,backgroundColor:'#fff',borderRadius:12,padding:10,marginBottom:6},
 unread:{backgroundColor:mobileDesign.mintSoft},dot:{width:8,height:8,borderRadius:4,backgroundColor:mobileDesign.emerald,marginTop:6},readDot:{backgroundColor:mobileDesign.border},
 copy:{flex:1,minWidth:0},title:{fontSize:15,lineHeight:21,fontWeight:'700',color:mobileDesign.ink},body:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted,marginTop:2},
 meta:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted,marginTop:2},link:{fontSize:13,fontWeight:'600',color:mobileDesign.emerald,marginTop:4},
 empty:{padding:20,gap:6,alignItems:'center',marginTop:20},secondary:{minHeight:44,backgroundColor:'#fff',paddingHorizontal:12,paddingVertical:6,borderRadius:22,justifyContent:'center',alignItems:'center'},
 secondaryText:{fontSize:13,fontWeight:'600',color:mobileDesign.emerald},disabled:{opacity:.5},primary:{minHeight:44,alignSelf:'flex-start',paddingHorizontal:18,backgroundColor:mobileDesign.emerald,alignItems:'center',justifyContent:'center',borderRadius:22},primaryText:{color:'#fff',fontWeight:'700',fontSize:14},
 errorBox:{padding:12,borderRadius:12,backgroundColor:'#fdf2f2',gap:8},error:{color:'#a73530',fontSize:13,lineHeight:20},
})
