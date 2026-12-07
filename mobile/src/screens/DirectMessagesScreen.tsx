import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {FeedbackDialog} from '../components/FeedbackDialog'
import {useCallback,useRef,useState} from 'react'
import {ActivityIndicator,AppState,FlatList,KeyboardAvoidingView,Modal,Platform,Pressable,RefreshControl,StyleSheet,Switch,Text,TextInput,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import type {NativeStackScreenProps} from '@react-navigation/native-stack'
import type {RootStackParamList} from '../navigation'
import {api,ApiClientError,formatDateTime,type DirectContact,type DirectConversation,type DirectDetail,type DirectMessage} from '../api/client'
import {useSession} from '../store/session'
import {readTextRetry,saveTextRetry,clearTextRetry} from '../lib/direct-text-retry'
import {validPendingText,type PendingText} from '../lib/direct-text-retry-policy'
import {mobileDesign} from '../ui/PremiumUI'
import {inboxRefreshPage,shouldClearDirectRead} from '../lib/direct-inbox-read'
import {nextOrderCursor} from '../lib/order-history'
import {subscribeActivity} from '../lib/activity-signal'
import ChatVoiceRecorder from '../components/ChatVoiceRecorder'
import ChatVoicePlayer from '../components/ChatVoicePlayer'
import DirectCallControls from '../components/DirectCallControls'

type Props=NativeStackScreenProps<RootStackParamList,'DirectMessages'>
export default function DirectMessagesScreen(props:Props){
 const styles=useAdaptiveStyles(baseStyles)
 const {status,user}=useSession()
 if(status!=='authenticated'||!user)return <View style={styles.center}><Text style={styles.title}>Sign in to view messages.</Text><Action label="Sign in" onPress={()=>props.navigation.navigate('Login',{returnTo:'DirectMessages'})}/></View>
 return <Inbox key={user.id+':'+(props.route.params?.id??'inbox')} userId={user.id} {...props}/>
}
function Action({label,onPress,disabled=false,secondary=false}:{label:string;onPress:()=>void;disabled?:boolean;secondary?:boolean}){
 const styles=useAdaptiveStyles(baseStyles)
 return <Pressable accessibilityRole="button" disabled={disabled} style={[styles.button,secondary&&styles.secondary,disabled&&{opacity:.5}]} onPress={onPress}><Text style={[styles.buttonText,secondary&&styles.secondaryText]}>{label}</Text></Pressable>
}
function Inbox({userId,route,navigation}:Props&{userId:string}){
 const styles=useAdaptiveStyles(baseStyles)
 const id=route.params?.id
 const [rows,setRows]=useState<DirectConversation[]>([])
 const [contacts,setContacts]=useState<DirectContact[]|null>(null)
 const [query,setQuery]=useState(''),[searching,setSearching]=useState(false),[searchError,setSearchError]=useState(''),[searchRetry,setSearchRetry]=useState(0)
 const [contactPages,setContactPages]=useState<string[]>([]),[contactCursor,setContactCursor]=useState<string|null>(null)
 const searchRevision=useRef(0)
 const [detail,setDetail]=useState<DirectDetail|null>(null)
 const [older,setOlder]=useState<DirectMessage[]>([])
 const [cursor,setCursor]=useState<string|null>(null)
 const [page,setPage]=useState(1),pageRef=useRef(1)
 const [inboxFilter,setInboxFilter]=useState<'all'|'unread'|'requests'>('all')
 const [hasMore,setHasMore]=useState(false)
 const [draft,setDraft]=useState('')
 const [attachmentEnabled,setAttachmentEnabled]=useState(false)
 const [file,setFile]=useState<{uri:string;name:string;mimeType:string;size?:number}|null>(null)
 const pendingFile=useRef<{uri:string;caption:string;key:string}|null>(null)
 useFocusEffect(useCallback(()=>{
  if(!id)return
  let alive=true
  void api.directMessages.attachmentConfig().then(result=>{if(alive)setAttachmentEnabled(result.enabled)}).catch(()=>{})
  return()=>{alive=false}
 },[id]))
 const [reportTarget,setReportTarget]=useState<string|null>(null)
 const [safetyTarget,setSafetyTarget]=useState<'block'|'mute'|null>(null)
 const [reportReason,setReportReason]=useState('SPAM')
 const [reportDetails,setReportDetails]=useState('')
 const [reportStatus,setReportStatus]=useState('')
 const [reported,setReported]=useState<string[]>([])
 const [showChatSettings,setShowChatSettings]=useState(false)
 const [shareActivity,setShareActivity]=useState(false)
 const [peerActivity,setPeerActivity]=useState({active:false,typing:false})
 const lastTyping=useRef(0)
 const canShare=detail?.conversation.canSend===true
 useFocusEffect(useCallback(()=>{
  if(!id||!canShare)return
  let alive=true,inFlight=false
  const tick=async()=>{
   if(!alive||inFlight||AppState.currentState!=='active')return
   inFlight=true
   try{
    const result=await api.directMessages.activity({id,expectedUserId:userId,share:shareActivity,typing:shareActivity&&Date.now()-lastTyping.current<6000})
    if(alive)setPeerActivity(result)
   }catch{if(alive)setPeerActivity({active:false,typing:false})}
   finally{inFlight=false}
  }
  void tick()
  const timer=setInterval(()=>void tick(),4000)
  const sub=AppState.addEventListener('change',state=>{if(state==='active')void tick()})
  return()=>{alive=false;clearInterval(timer);sub.remove()}
 },[id,canShare,shareActivity,userId]))

 const [error,setError]=useState(''),[actionError,setActionError]=useState('')
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(false)
 const [loaded,setLoaded]=useState(false)
 const active=useRef(false)
 const revision=useRef(0)
 const loadingRef=useRef(false),readController=useRef<AbortController|null>(null)
 const [queued,setQueued]=useState<PendingText|null>(null)
 const [journalReady,setJournalReady]=useState(false)
 const [retryNotice,setRetryNotice]=useState('')
 const retryLock=useRef(false)
 useFocusEffect(useCallback(()=>{
  let alive=true
  void readTextRetry(userId).then(record=>{if(alive){setQueued(record);setJournalReady(true)}}).catch(()=>{if(alive)setJournalReady(true)})
  return()=>{alive=false}
 },[userId]))
 const lastRead=useRef('')
 const historyStarted=useRef(false)
 const load=useCallback(async(requested?:number)=>{
  const next=inboxRefreshPage(pageRef.current,requested)
  if(!active.current||loadingRef.current)return
  loadingRef.current=true
  const rev=++revision.current,c=new AbortController();readController.current=c
  setLoading(true)
  const current=()=>active.current&&rev===revision.current&&!c.signal.aborted
  try{
   if(id){
    const result=await api.directMessages.detail(userId,id,undefined,c.signal)
    if(!current())return
    setDetail(result);if(!historyStarted.current)setCursor(result.nextCursor)
    const unread=result.items.find(m=>m.senderId!==userId&&!m.readAt)
    if(unread&&lastRead.current!==unread.id&&AppState.currentState==='active'){
     lastRead.current=unread.id
     void api.directMessages.mutate({action:'read',id,throughId:unread.id,expectedUserId:userId}).catch(()=>{lastRead.current=''})
    }
   }else{
    const result=await api.directMessages.list(userId,next,c.signal)
    if(!current())return
    setRows(result.items);pageRef.current=next;setPage(next);setHasMore(result.hasMore)
   }
   setLoaded(true);setError('')
  }catch(err){if(current()){if(shouldClearDirectRead(err instanceof ApiClientError?err.status:undefined)){setRows([]);setDetail(null);setOlder([]);setCursor(null);setContacts(null);setHasMore(false);historyStarted.current=false;lastRead.current=''}setError(err instanceof Error?err.message:'Could not load messages.')}}
  finally{if(current()){setLoading(false);loadingRef.current=false}}
 },[id,userId])
 useFocusEffect(useCallback(()=>{
  active.current=true;loadingRef.current=false
  void load()
  const refresh=()=>{if(AppState.currentState==='active')void load()}
  const sub=subscribeActivity(userId,refresh)
  const timer=setInterval(refresh,5000)
  return()=>{active.current=false;revision.current++;readController.current?.abort();loadingRef.current=false;sub();clearInterval(timer)}
 },[load,userId]))
 const mutate=async(data:Record<string,unknown>)=>{
  if(!active.current||busy)return
  setBusy(true);setActionError('')
  try{
   const result=await api.directMessages.mutate({...data,expectedUserId:userId})
   if(!active.current)return
   if(data.action==='request'&&result.conversation){navigation.push('DirectMessages',{id:result.conversation.id});return}
   await load()
  }catch(err){if(active.current)setActionError(err instanceof Error?err.message:'Could not complete action.')}
  finally{if(active.current)setBusy(false)}
 }
 const changeQuery=(value:string)=>{searchRevision.current++;setQuery(value);setContactPages([]);setContactCursor(null);setContacts(null);setSearchError('');setSearching(value.trim().length>=2)}
 useFocusEffect(useCallback(()=>{
  const q=query.trim(),rev=++searchRevision.current,c=new AbortController(),after=contactPages.at(-1)??null
  if(id||q.length<2){setContacts(null);setSearching(false);return()=>c.abort()}
  setSearching(true);setSearchError('');setContacts(null);setContactCursor(null)
  const timer=setTimeout(()=>{void api.directMessages.contacts(userId,q,c.signal,after).then(r=>{if(!c.signal.aborted&&rev===searchRevision.current){const next=nextOrderCursor(r,after);setContacts(r.items);setContactCursor(next)}}).catch(e=>{if(!c.signal.aborted&&rev===searchRevision.current)setSearchError(e instanceof Error?e.message:'Could not find contacts.')}).finally(()=>{if(!c.signal.aborted&&rev===searchRevision.current)setSearching(false)})},250)
  return()=>{c.abort();clearTimeout(timer);searchRevision.current++}
 },[query,id,userId,searchRetry,contactPages]))
 const visibleRows=rows.filter(r=>(inboxFilter==='all'||(inboxFilter==='unread'?!!r.unread:r.status==='PENDING'))&&(!query.trim()||(r.peer?.displayName??'').toLowerCase().includes(query.trim().toLowerCase())))
 const submitReport=async()=>{
  if(!reportTarget||busy||!active.current)return
  setBusy(true);setActionError('')
  try{
   await api.directMessages.mutate({action:'report',id,messageId:reportTarget,reason:reportReason,details:reportDetails,expectedUserId:userId})
   if(active.current){setReported(v=>[...v,reportTarget]);setReportStatus('Report submitted to moderation.');setReportTarget(null)}
  }catch(err){if(active.current)setActionError(err instanceof Error?err.message:'Could not submit report.')}
  finally{if(active.current)setBusy(false)}
 }
 const pickFile=async()=>{
  if(busy||file||queued||!journalReady)return
  setActionError('')
  try{
   const picker=await import('expo-document-picker')
   const result=await picker.getDocumentAsync({type:['image/jpeg','image/png','image/webp','application/pdf'],multiple:false,copyToCacheDirectory:true})
   if(result.canceled||!active.current)return
   const picked=result.assets[0]
   if(!picked?.mimeType||!['image/jpeg','image/png','image/webp','application/pdf'].includes(picked.mimeType)||picked.size===undefined||picked.size>2097152||picked.size<1){setActionError('Choose a supported file no larger than 2 MB.');return}
   setFile({uri:picked.uri,name:picked.name,mimeType:picked.mimeType,size:picked.size})
  }catch{if(active.current)setActionError('Could not open file picker.')}
 }
 const sendFile=async()=>{
  if(!file||!id||busy||!active.current)return
  if(await readTextRetry(userId)){setActionError('Resolve the pending text message first.');return}
  const caption=draft.trim()
  if(pendingFile.current&&(pendingFile.current.uri!==file.uri||pendingFile.current.caption!==caption)){setActionError('Retry the original attachment and caption first.');return}
  setBusy(true);setActionError('')
  try{
   if(!pendingFile.current){const crypto=await import('expo-crypto');pendingFile.current={uri:file.uri,caption,key:crypto.randomUUID()}}
   const form=new FormData()
   form.append('id',id);form.append('expectedUserId',userId);form.append('clientKey',pendingFile.current.key);form.append('caption',caption)
   // React Native FormData accepts the file URI descriptor, not a browser File.
   form.append('file',{uri:file.uri,name:file.name,type:file.mimeType} as unknown as Blob)
   await api.directMessages.uploadAttachment(form)
   pendingFile.current=null
   if(active.current){setFile(null);setDraft('');lastTyping.current=0;await load()}
   const fs=await import('expo-file-system')
   if(fs.cacheDirectory&&file.uri.startsWith(fs.cacheDirectory))await fs.deleteAsync(file.uri,{idempotent:true}).catch(()=>{})
  }catch(err){if(active.current)setActionError(err instanceof Error?err.message:'Could not send attachment. Retry with the same file.')}
  finally{if(active.current)setBusy(false)}
 }
 const openFile=async(messageId:string)=>{
  if(busy||!active.current)return
  setBusy(true);setActionError('')
  let temp:string|undefined
  try{
   const sharing=await import('expo-sharing'),fs=await import('expo-file-system'),crypto=await import('expo-crypto')
   if(!fs.cacheDirectory||!await sharing.isAvailableAsync())throw new Error('File sharing is not available on this device.')
   const result=await api.directMessages.getAttachment(messageId,userId)
   if(!active.current)return
   if(!['image/webp','application/pdf'].includes(result.mime)||result.size>2097152)throw new Error('Unsupported attachment.')
   temp=fs.cacheDirectory+'ievx-chat-'+crypto.randomUUID()+(result.mime==='application/pdf'?'.pdf':'.webp')
   await fs.writeAsStringAsync(temp,result.base64,{encoding:fs.EncodingType.Base64})
   if(active.current)await sharing.shareAsync(temp,{mimeType:result.mime,dialogTitle:result.filename})
  }catch(err){if(active.current)setActionError(err instanceof Error?err.message:'Could not open attachment.')}
  finally{
   if(temp){const fs=await import('expo-file-system');await fs.deleteAsync(temp,{idempotent:true}).catch(()=>{})}
   if(active.current)setBusy(false)
  }
 }
 const resolveText=async(mode:'retry'|'check'|'discard',record:PendingText)=>{
  if(!active.current||busy||retryLock.current||record.conversationId!==id)return
  if(!validPendingText(record,userId)){setActionError('This pending copy has expired. Reopen the conversation to refresh.');return}
  retryLock.current=true;setBusy(true);setActionError('')
  try{
   const result=await api.directMessages.sendStatus(id,userId,record.key)
   if(!active.current)return
   if(!result.committed&&mode==='check'){setRetryNotice('Not confirmed yet. Retry when connected.');return}
   if(!result.committed&&mode==='retry')await api.directMessages.mutate({action:'send',id,expectedUserId:userId,body:record.body,clientKey:record.key})
   await clearTextRetry(userId,record.key)
   if(active.current){setQueued(null);setDraft('');lastTyping.current=0;setRetryNotice(result.committed||mode==='retry'?'Message confirmed.':'Pending copy discarded. An in-flight request may still arrive.');await load()}
  }catch(err){if(active.current)setActionError(err instanceof Error?err.message:'Delivery is unconfirmed. Retry the same message.')}
  finally{retryLock.current=false;if(active.current)setBusy(false)}
 }
 const send=async()=>{
  if(file){await sendFile();return}
  const body=draft.trim()
  if(!id||!body||busy||retryLock.current||!journalReady||!active.current)return
  retryLock.current=true
  let record:PendingText|null=null
  try{
   const old=await readTextRetry(userId)
   if(old){if(active.current){setQueued(old);setActionError('Resolve your pending message first.')}return}
   const crypto=await import('expo-crypto')
   const next={owner:userId,conversationId:id,key:crypto.randomUUID(),body,createdAt:Date.now()}
   const result=await saveTextRetry(next)
   if(!result.saved){if(active.current)setActionError('Could not reserve a retry record.');return}
   if(!active.current)return
   record=next;setQueued(record)
   setRetryNotice(result.durable?'Protected local copy saved until delivery is confirmed.':'This message is kept in memory only. Closing the app may lose the local copy.')
  }catch{if(active.current)setActionError('Could not prepare the message.')}
  finally{retryLock.current=false}
  if(record)await resolveText('retry',record)
 }
 const more=async()=>{
  if(!id||!cursor||busy)return
  setBusy(true);setActionError('')
  try{const result=await api.directMessages.detail(userId,id,cursor);if(active.current){historyStarted.current=true;setOlder(v=>[...v,...result.items]);setCursor(result.nextCursor)}}
  catch(err){if(active.current)setActionError(err instanceof Error?err.message:'Could not load history.')}
  finally{if(active.current)setBusy(false)}
 }
 const retryPanel=queued?<View style={styles.card}><Text style={styles.title}>Message delivery pending</Text>{queued.conversationId===id?<><Text style={styles.message}>{queued.body}</Text><View style={[styles.row,{flexWrap:'wrap'}]}><Action label="Retry" disabled={busy||!detail?.conversation.canSend} onPress={()=>void resolveText('retry',queued)}/><Action label="Check delivery" secondary disabled={busy} onPress={()=>void resolveText('check',queued)}/><Action label="Discard if unconfirmed" secondary disabled={busy} onPress={()=>void resolveText('discard',queued)}/></View></>:<Action label="Open pending conversation" secondary onPress={()=>navigation.push('DirectMessages',{id:queued.conversationId})}/>}</View>:null
 const actionFeedback=<FeedbackDialog error={actionError} notice={reportStatus} blocked={!!safetyTarget||!!reportTarget} onDismiss={()=>{setActionError('');setReportStatus('')}}/>
 const feedback=error?<View style={styles.error}><Text accessibilityRole="alert" style={styles.errorText}>{error}</Text><Action secondary label="Refresh" onPress={()=>{setError('');void load(page)}}/></View>:null
 if(!id)return <>{actionFeedback}<FlatList style={styles.screen} contentContainerStyle={styles.content} data={visibleRows} keyboardShouldPersistTaps="handled" keyExtractor={r=>r.id} refreshControl={<RefreshControl refreshing={loading} onRefresh={()=>void load()}/>}
  ListHeaderComponent={<View style={styles.stack}><Text style={styles.heading}>Messages</Text><Text style={styles.muted}>Private conversations</Text><View style={styles.inboxTabs}>{(['all','unread','requests'] as const).map(filter=><Pressable key={filter} accessibilityRole="button" accessibilityState={{selected:inboxFilter===filter}} onPress={()=>setInboxFilter(filter)} style={[styles.inboxTab,inboxFilter===filter&&styles.inboxTabActive]}><Text style={[styles.inboxTabText,inboxFilter===filter&&styles.inboxTabActiveText]}>{filter==='all'?'All':filter==='unread'?'Unread':'Requests'}</Text></Pressable>)}</View>{inboxFilter!=='all'&&<Text style={styles.muted}>Showing matches on this page.</Text>}{feedback}{retryPanel}<View style={styles.row}><TextInput style={[styles.input,{flex:1}]} value={query} onChangeText={changeQuery} maxLength={80} autoCorrect={false} placeholder="Find a connection" placeholderTextColor={styles.muted.color} accessibilityLabel="Find a connection"/>{query.length>0&&<Action label="Clear" secondary onPress={()=>changeQuery('')}/>}</View>{query.trim().length===1&&<Text style={styles.muted}>Type one more character to find connections.</Text>}{searching&&<Text accessibilityLiveRegion="polite" style={styles.muted}>Finding connections…</Text>}{searchError&&<View style={styles.card}><Text accessibilityRole="alert" style={styles.muted}>{searchError}</Text><Action label="Retry search" secondary onPress={()=>setSearchRetry(v=>v+1)}/></View>}{contacts!==null&&<View style={styles.card}><Text style={styles.title}>Your connections</Text>{contacts.length===0?<Text style={styles.muted}>No matching connections.</Text>:contacts.map(p=><Pressable key={p.id} style={styles.contact} disabled={busy} onPress={()=>void mutate({action:'request',userId:p.id})}><Text style={styles.title}>{p.displayName}</Text><Text style={styles.link}>Message ›</Text></Pressable>)}<View style={styles.row}>{contactPages.length>0&&<Action secondary label="Previous connections" disabled={searching||busy} onPress={()=>{searchRevision.current++;setSearching(true);setContactPages(p=>p.slice(0,-1))}}/>}{contactCursor&&<Action secondary label="More connections" disabled={searching||busy} onPress={()=>{searchRevision.current++;setSearching(true);setContactPages(p=>[...p,contactCursor])}}/>}</View></View>}{searchError&&contactPages.length>0&&<Action secondary label="Restart search" onPress={()=>{searchRevision.current++;setContactPages([])}}/>}</View>}
  ListEmptyComponent={query.trim()?null:!loaded&&loading?<ActivityIndicator color={mobileDesign.emerald}/>:loaded?<View style={styles.emptyCard}><Text style={styles.title}>{inboxFilter==='all'?'Start a conversation':'No matching conversations on this page'}</Text><Text style={styles.muted}>{inboxFilter==='all'?'Find a connection to send your first message.':'Switch to All or browse another page.'}</Text></View>:null}
  renderItem={({item})=><Pressable style={styles.contact} accessibilityRole="button" onPress={()=>navigation.push('DirectMessages',{id:item.id})}><View style={styles.avatar}><Text style={styles.link}>{(item.peer?.displayName??'M').slice(0,1).toUpperCase()}</Text></View><View style={{flex:1,minWidth:0}}><Text numberOfLines={1} style={styles.title}>{item.peer?.displayName??'Member'}</Text><Text style={styles.muted}>{item.status==='PENDING'?'Message request':item.status==='DECLINED'?'Request declined':'Private conversation'}</Text></View>{!!item.unread&&<View style={styles.badge}><Text style={styles.buttonText}>{item.unread}</Text></View>}</Pressable>}
  ListFooterComponent={hasMore||page>1?<View style={styles.row}><Text style={styles.muted}>Page {page}</Text><Action label="Previous" secondary disabled={page<=1||loading} onPress={()=>void load(page-1)}/><Action label="Next" secondary disabled={!hasMore||loading} onPress={()=>void load(page+1)}/></View>:null}/></>
 const c=detail?.conversation
 if(!c)return <View style={styles.center}>{feedback}{loading&&<ActivityIndicator color={mobileDesign.emerald}/>}<Text style={styles.muted}>Loading conversation…</Text></View>
 const toggleSafety=async()=>{
  if(!safetyTarget||busy)return
  const kind=safetyTarget,enabled=kind==='block'?!c.blockedByMe:!c.mutedByMe
  setSafetyTarget(null)
  if(kind==='block'&&enabled){setShareActivity(false);lastTyping.current=0}
  await mutate({action:'safety',id,kind,enabled})
 }
 const messages=Array.from(new Map([...older,...(detail?.items??[])].map(m=>[m.id,m])).values()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id))
 return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS==='ios'?'padding':undefined} keyboardVerticalOffset={Platform.OS==='ios'?85:0}>
  {actionFeedback}<View style={styles.threadHeader}><View style={styles.identityRow}>
    <View style={styles.avatar}><Text style={styles.link}>{(c.peer?.displayName??'M').slice(0,1).toUpperCase()}</Text></View>
    <View style={{flex:1,minWidth:0}}><Text numberOfLines={1} style={styles.title}>{c.peer?.displayName??'Member'}</Text><Text style={styles.muted}>{c.canSend&&peerActivity.typing?'Typing…':c.canSend&&peerActivity.active?'Active in this chat':'Private conversation'}</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel="Chat settings" accessibilityState={{expanded:showChatSettings}} onPress={()=>setShowChatSettings(v=>!v)} style={styles.settingsButton}><Text style={styles.link}>{showChatSettings?'Done':'Settings'}</Text></Pressable>
  </View>{feedback}{retryPanel}{!!retryNotice&&<Text style={styles.muted}>{retryNotice}</Text>}{!!reportStatus&&<Text accessibilityLiveRegion="polite" style={styles.muted}>{reportStatus}</Text>}{showChatSettings&&<><View style={styles.row}><Action label={c.mutedByMe?'Unmute':'Mute'} secondary disabled={busy} onPress={()=>setSafetyTarget('mute')}/><Action label={c.blockedByMe?'Unblock':'Block'} secondary disabled={busy} onPress={()=>setSafetyTarget('block')}/></View>{c.canSend&&<View style={styles.activityRow}><Text style={styles.muted}>Share chat activity</Text><Switch accessibilityLabel="Share chat activity" value={shareActivity} onValueChange={value=>{setShareActivity(value);lastTyping.current=0}}/></View>}</>}</View>
  {c.status==='ACCEPTED'&&<DirectCallControls key={userId+':'+c.id} conversationId={c.id} userId={userId} canSend={!!c.canSend}/>}
  {c.status==='PENDING'?<View style={styles.content}><Text style={styles.title}>{c.requesterId===userId?'Waiting for acceptance':'Message request'}</Text>{c.requesterId!==userId&&<View style={styles.row}><Action label="Accept" disabled={busy} onPress={()=>void mutate({action:'accept',id})}/><Action label="Decline" secondary disabled={busy} onPress={()=>void mutate({action:'decline',id})}/></View>}</View>:c.status==='DECLINED'?<View style={styles.content}><Text style={styles.muted}>This request was declined.</Text></View>:<>
  <FlatList inverted contentContainerStyle={styles.content} data={messages} keyExtractor={m=>m.id} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Text style={styles.muted}>Start the conversation.</Text>} ListFooterComponent={cursor?<Action label="Load older messages" secondary disabled={busy} onPress={()=>void more()}/>:null} renderItem={({item})=>{const mine=item.senderId===userId;return <View style={[styles.bubble,mine&&styles.mine]}><Text style={[styles.message,mine&&styles.mineText]}>{item.removedAt?'Message removed by moderation':item.body}</Text>{!item.removedAt&&item.attachment?.mime.startsWith('audio/')&&<ChatVoicePlayer key={userId+':'+item.id} messageId={item.id} userId={userId} mime={item.attachment.mime}/>}{!item.removedAt&&item.attachment&&!item.attachment.mime.startsWith('audio/')&&<Pressable accessibilityRole="button" disabled={busy} style={{padding:8,borderWidth:1,borderColor:mine?'#fff':mobileDesign.border,borderRadius:10,marginTop:6}} onPress={()=>void openFile(item.id)}><Text style={[styles.message,mine&&styles.mineText]}>{item.attachment.filename}</Text><Text style={[styles.timestamp,mine&&styles.mineText]}>{Math.ceil(item.attachment.size/1024)} KB · Open file</Text></Pressable>}{!mine&&!item.removedAt&&<Pressable accessibilityRole="button" disabled={busy||reported.includes(item.id)} style={{minHeight:44,justifyContent:'center'}} onPress={()=>{setReportTarget(item.id);setReportReason('SPAM');setReportDetails('');setError('')}}><Text style={styles.link}>{reported.includes(item.id)?'Reported':'Report message'}</Text></Pressable>}<Text style={[styles.timestamp,mine&&styles.mineText]}>{formatDateTime(item.createdAt)}{mine?(item.readAt?' · Read':' · Sent'):''}</Text></View>}}/>
  {c.canSend?<View style={{backgroundColor:styles.composer.backgroundColor}}>{attachmentEnabled&&!file&&<View style={{paddingHorizontal:12,paddingTop:6}}><ChatVoiceRecorder disabled={busy||!!queued||!journalReady} onFile={recorded=>{setFile(recorded);setError('')}} onError={setActionError}/></View>}{file&&<View style={{padding:10,flexDirection:'row',alignItems:'center',gap:8}}><Text style={[styles.muted,{flex:1}]}>{file.name} · {Math.ceil((file.size??0)/1024)} KB</Text><Action secondary label="Remove" disabled={busy} onPress={()=>{if(pendingFile.current){setActionError('Retry the pending attachment before removing it.');return}const uri=file.uri;setFile(null);void import('expo-file-system').then(fs=>{if(fs.cacheDirectory&&uri.startsWith(fs.cacheDirectory))return fs.deleteAsync(uri,{idempotent:true})}).catch(()=>{})}}/></View>}<View style={styles.composer}>{attachmentEnabled&&<Action secondary label="+" disabled={busy||!!file||!!queued||!journalReady} onPress={()=>void pickFile()}/>}<TextInput editable={!queued&&journalReady} accessibilityLabel="Message" style={[styles.input,{flex:1,maxHeight:100}]} multiline value={draft} onChangeText={value=>{setDraft(value);lastTyping.current=value.trim()?Date.now():0}} placeholder="Write a message…" placeholderTextColor={styles.muted.color} maxLength={4000}/><Action label="Send" disabled={busy||!!queued||!journalReady||(!file&&!draft.trim())} onPress={()=>void send()}/></View></View>:<View style={styles.content}><Text style={styles.muted}>Sending is unavailable for this contact.</Text></View>}
  </>}
  <Modal visible={!!safetyTarget} transparent animationType="fade" onRequestClose={()=>setSafetyTarget(null)}>
   <View style={styles.reportBackdrop}><View style={styles.reportCard} accessibilityViewIsModal><Text style={styles.heading}>{safetyTarget==='block'?(c.blockedByMe?'Unblock contact?':'Block contact?'):(c.mutedByMe?'Unmute contact?':'Mute contact?')}</Text><Text style={styles.muted}>{safetyTarget==='block'?(c.blockedByMe?'Remove your block. The other person may still have blocked you.':'Stop new private messages and chat activity. Existing history remains available.'):(c.mutedByMe?'Resume eligible message alerts.':'Stop new message alerts without blocking messages.')}</Text><View style={styles.row}><Action label="Cancel" secondary onPress={()=>setSafetyTarget(null)}/><Action label="Confirm" disabled={busy} onPress={()=>void toggleSafety()}/></View></View></View>
  </Modal>
  <Modal visible={!!reportTarget} transparent animationType="fade" onRequestClose={()=>{if(!busy)setReportTarget(null)}}>
   <View style={styles.reportBackdrop}><View style={styles.reportCard} accessibilityViewIsModal>
    <Text style={styles.heading}>Report message</Text><Text style={styles.muted}>Only the selected message will be available to authorized moderators.</Text>
    {['SPAM','OFFENSIVE','FRAUD','OTHER'].map(reason=><Pressable key={reason} accessibilityRole="radio" accessibilityState={{checked:reportReason===reason}} onPress={()=>setReportReason(reason)} style={[styles.secondary,{padding:12,borderRadius:10,borderWidth:1},reportReason===reason&&{borderColor:mobileDesign.emerald}]}><Text style={styles.title}>{reason==='OFFENSIVE'?'Harassment or offensive content':reason==='FRAUD'?'Fraud or scam':reason==='SPAM'?'Spam':'Other'}</Text></Pressable>)}
    <TextInput accessibilityLabel="Optional report details" style={styles.input} placeholder="Optional details" multiline maxLength={1000} value={reportDetails} onChangeText={setReportDetails}/>
    {!!actionError&&<Text accessibilityRole="alert" style={styles.errorText}>{actionError}</Text>}
    <View style={styles.row}><Action label="Cancel" secondary disabled={busy} onPress={()=>setReportTarget(null)}/><Action label={busy?'Submitting…':'Submit report'} disabled={busy} onPress={()=>void submitReport()}/></View>
   </View></View>
  </Modal>
 </KeyboardAvoidingView>
}
const baseStyles=StyleSheet.create({
 reportBackdrop:{flex:1,backgroundColor:'rgba(0,0,0,0.45)',justifyContent:'center',padding:18},reportCard:{backgroundColor:'#fff',borderRadius:14,padding:12,gap:7},screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,gap:6},center:{flex:1,justifyContent:'center',padding:20,gap:12},stack:{gap:10,marginBottom:12},
 inboxTabs:{flexDirection:'row',flexWrap:'wrap',gap:6},inboxTab:{minHeight:44,paddingHorizontal:14,borderRadius:22,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',justifyContent:'center'},inboxTabActive:{backgroundColor:mobileDesign.emerald,borderColor:mobileDesign.emerald},inboxTabText:{fontSize:13,fontWeight:'700',color:mobileDesign.ink},inboxTabActiveText:{color:'#fff'},
 heading:{fontSize:24,fontWeight:'700',color:mobileDesign.ink},title:{fontSize:15,fontWeight:'700',color:mobileDesign.ink},muted:{fontSize:13,color:mobileDesign.inkMuted,lineHeight:19},link:{color:mobileDesign.emerald,fontWeight:'700',fontSize:13},
 activityRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,marginTop:6},card:{padding:12,backgroundColor:'#fff',borderRadius:15,borderWidth:1,borderColor:mobileDesign.border,gap:6},contact:{flexDirection:'row',alignItems:'center',gap:10,padding:10,borderRadius:16,backgroundColor:'#fff',minHeight:60,marginBottom:4},avatar:{width:42,height:42,borderRadius:21,backgroundColor:'#e4f5ed',alignItems:'center',justifyContent:'center'},badge:{backgroundColor:mobileDesign.emerald,borderRadius:20,paddingHorizontal:8,paddingVertical:4},
 input:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:18,minHeight:44,padding:8,color:mobileDesign.ink,fontSize:15},button:{minHeight:44,paddingHorizontal:12,borderRadius:22,backgroundColor:mobileDesign.emerald,justifyContent:'center',alignItems:'center'},buttonText:{fontWeight:'700',color:'#fff',fontSize:14},secondary:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border},secondaryText:{color:mobileDesign.emerald},
 error:{backgroundColor:'#fdf2f2',padding:10,borderRadius:12,gap:8},errorText:{color:'#a73530',fontSize:13},identityRow:{flexDirection:'row',alignItems:'center',gap:8},settingsButton:{minHeight:44,paddingHorizontal:9,justifyContent:'center',borderRadius:10,backgroundColor:mobileDesign.mintSoft},emptyCard:{padding:16,gap:6,backgroundColor:'#fff',borderRadius:18},threadHeader:{padding:8,backgroundColor:'#fff',borderBottomWidth:1,borderColor:mobileDesign.border,gap:4},composer:{flexDirection:'row',alignItems:'flex-end',padding:8,gap:6,backgroundColor:'#fff',borderTopWidth:1,borderColor:mobileDesign.border},bubble:{maxWidth:'88%',alignSelf:'flex-start',backgroundColor:'#fff',borderRadius:18,borderBottomLeftRadius:5,padding:10,marginVertical:2},mine:{alignSelf:'flex-end',backgroundColor:mobileDesign.emerald,borderBottomLeftRadius:18,borderBottomRightRadius:5},message:{fontSize:14,lineHeight:20,color:mobileDesign.ink},mineText:{color:'#fff'},timestamp:{marginTop:5,fontSize:10,color:mobileDesign.inkMuted,textAlign:'right'}
})
