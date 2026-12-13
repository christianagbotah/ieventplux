import {PrivateStreamStart} from '../components/PrivateStreamStart'
import {PrivateRecordingStudio} from '../components/PrivateRecordingStudio'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Authenticated native organizer studio. All records are scoped by server-verified
 * accepted memberships; the client-side role badge is only a UI affordance. */
import {useCallback,useMemo,useRef,useState} from 'react'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import {useFocusEffect} from '@react-navigation/native'
import {ActivityIndicator,FlatList,Image,Linking,Pressable,RefreshControl,StyleSheet,Text,TextInput,View} from 'react-native'
import {absoluteUrl,api,formatDate,type Membership,type OrganizerEventCard} from '../api/client'
import {nativeStudioPage,canRequestNativeStreamStop,nativeStreamStatus,nativeStreamStopNotice,BLANK_STUDIO_SCHEDULE,STUDIO_ACCESS_POLICIES,canScheduleNativeBroadcast,nativeSchedulePayload,nativeScheduleAcknowledged,type NativeStudioBroadcast} from '../lib/native-stream-studio'
import {organizerWebLinks} from '../lib/organizer-web-path'
import {canManageNativeEvent} from '../lib/organizer-event-form'
import {useSession} from '../store/session'
import {theme} from '../theme'
import {PremiumBackdrop,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import type {OrganizerStudioScreenProps} from '../navigation'

const WEB='https://ieventplux.lightworldtech.com/#'
export default function OrganizerStudioScreen(props:OrganizerStudioScreenProps){
 const {user,status}=useSession()
 return <Studio key={(user?.id??'guest')+':'+status} {...props}/>
}
function Studio({navigation}:OrganizerStudioScreenProps){
 const styles=useAdaptiveStyles(baseStyles)

  const {status,user}=useSession()
  const [orgs,setOrgs]=useState<Membership[]>([])
  const [orgId,setOrgId]=useState<string|null>(null)
  const [orgLoading,setOrgLoading]=useState(true)
  const [loading,setLoading]=useState(false)
  const [refreshing,setRefreshing]=useState(false)
  const [loadingMore,setLoadingMore]=useState(false)
  const [items,setItems]=useState<OrganizerEventCard[]>([])
  const [page,setPage]=useState(1)
  const [total,setTotal]=useState(0)
  const [loadedOrg,setLoadedOrg]=useState<string|null>(null)
  const [hasMore,setHasMore]=useState(false)
  const [orgError,setOrgError]=useState('')
  const [listError,setListError]=useState('')
  const [pageError,setPageError]=useState('')
  const [webError,setWebError]=useState('')
  const requestRevision=useRef(0)
  const appendRevision=useRef<number|null>(null)
  const selected=useMemo(()=>orgs.find(o=>o.orgId===orgId),[orgs,orgId])
  const canEdit=selected ? canManageNativeEvent(selected.role) : false
  const scopeReady=!!orgId&&loadedOrg===orgId&&!orgLoading&&!loading&&!listError
  const visibleEvents=scopeReady?items.filter(event=>event.org.id===orgId):[]

  const refreshOrgs=useCallback(async()=>{
    if(status!=='authenticated')return
    setOrgLoading(true)
    try{
      const result=await api.organizer.memberships()
      setOrgs(result.items)
      setOrgId(current=>result.items.some(o=>o.orgId===current)?current:result.items[0]?.orgId??null)
      setOrgError('')
    }catch(e){setOrgs([]);setOrgId(null);setOrgError(e instanceof Error?e.message:'Could not load organizations.')}
    finally{setOrgLoading(false)}
  },[status])
  // Return from event editor or web organizer registration: get current memberships.
  useFocusEffect(useCallback(()=>{void refreshOrgs()},[refreshOrgs]))
  const load=useCallback(async(nextPage:number,replace:boolean)=>{
    if(!orgId)return
    const revision=replace ? ++requestRevision.current : requestRevision.current
    if(replace){appendRevision.current=null;setLoading(true);setLoadingMore(false);setPageError('')}
    else {
      if(appendRevision.current===revision)return
      appendRevision.current=revision;setLoadingMore(true);setPageError('')
    }
    try{
      const result=await api.organizer.events(orgId,nextPage)
      if(revision!==requestRevision.current)return
      if(replace)setItems(result.items)
      else setItems(existing=>{
        const known=new Set(existing.map(x=>x.id))
        return [...existing,...result.items.filter(x=>!known.has(x.id))]
      })
      setLoadedOrg(orgId);setPage(nextPage);setTotal(result.total);setHasMore(result.hasMore);setListError('')
    }catch(e){
      if(revision===requestRevision.current){
        const message=e instanceof Error?e.message:'Unable to load organizer events.'
        if(replace)setListError(message)
        else setPageError(message)
      }
    }finally{
      if(revision===requestRevision.current){
        if(appendRevision.current===revision)appendRevision.current=null
        setLoading(false);setLoadingMore(false);setRefreshing(false)
      }
    }
  },[orgId])
  useFocusEffect(useCallback(()=>{
    if(orgId){setLoadedOrg(null);setItems([]);setTotal(0);setHasMore(false);void load(1,true)}
    else {setLoadedOrg(null);setItems([]);setTotal(0);setHasMore(false)}
    return()=>{requestRevision.current++}
  },[orgId,load]))
  const openWeb=async(path:string)=>{
    try{setWebError('');await Linking.openURL(WEB+path)}
    catch{setWebError('Could not open the organizer website on this device.')}
  }
  const onRefresh=async()=>{
    setRefreshing(true)
    await Promise.all([refreshOrgs(),...(orgId?[load(1,true)]:[])])
    setRefreshing(false)
  }
  const header=<View style={styles.header}>
    <View style={styles.hero}>
      <PremiumBackdrop mode="midnight"/>
      <Text style={styles.heroTitle}>Organizer Studio</Text>
      <Text style={styles.heroSub}>Manage events across your organizations.</Text>
    </View>
    {orgError?<Text style={styles.error} accessibilityRole="alert">{orgError}</Text>:null}
    {webError?<Text style={styles.error} accessibilityRole="alert">{webError}</Text>:null}
    {orgLoading?<ActivityIndicator style={styles.loader} color={theme.colors.primary}/>:null}
    <Pressable style={styles.secondaryAction} accessibilityRole="button" onPress={()=>navigation.navigate('CreateOrganizer')}><Text style={styles.secondaryText}>＋ Create another organization</Text></Pressable>
    {orgs.length>0?<>
      <Text style={styles.sectionLabel}>YOUR ORGANIZATIONS</Text>
      <View style={styles.orgs}>{orgs.map(org=><Pressable accessibilityRole="button" accessibilityState={{selected:org.orgId===orgId}}
        key={org.orgId} onPress={()=>{if(org.orgId!==orgId){requestRevision.current++;setLoadedOrg(null);setOrgId(org.orgId)}}} style={[styles.orgChip,org.orgId===orgId&&styles.orgActive]}>
        <Text style={[styles.orgName,org.orgId===orgId&&styles.orgNameActive]} numberOfLines={1}>{org.orgName}</Text>
        <Text style={[styles.orgRole,org.orgId===orgId&&styles.orgRoleActive]}>{org.role.replaceAll('_',' ')}</Text>
      </Pressable>)}</View>
      <View style={styles.overview}>
        <View style={styles.overviewBanner}><PremiumBackdrop mode="midnight"/><Text style={styles.overviewLabel}>ORGANIZATION EVENTS</Text><Text style={styles.overviewValue}>{loading||listError||!scopeReady?'—':total.toLocaleString('en-US')}</Text><Text style={styles.overviewSub}>{selected?.orgName||'Selected organization'}</Text></View>
        <View style={styles.summaryRow}>
          {([{label:'Drafts',status:'DRAFT',kind:'event'},{label:'Published',status:'PUBLISHED',kind:'ticket'},{label:'Live',status:'LIVE',kind:'live'}] as const).map(metric=><View key={metric.status} style={styles.stats}><TileGlyph kind={metric.kind} size={30}/><Text style={styles.statNumber}>{loading||listError||!scopeReady?'—':items.filter(x=>x.org.id===orgId&&x.status===metric.status).length}</Text><Text style={styles.statCaption}>{metric.label}</Text></View>)}
        </View>
        {scopeReady&&visibleEvents.length>0&&<View style={styles.progressCard}><View style={styles.progressHeading}><Text style={styles.sectionLabel}>EVENTS LOADED</Text><Text style={styles.permissionNote}>{visibleEvents.length} of {total}</Text></View><View style={styles.progressTrack}><View style={[styles.progressFill,{flex:total>0?Math.min(visibleEvents.length/total,1):0}]}/><View style={{flex:total>0?Math.max(1-visibleEvents.length/total,0):1}}/></View></View>}
        <Text style={styles.permissionNote}>Status counts reflect loaded events only, not the entire organization.</Text>
      </View>
      {canEdit?<Pressable style={styles.create} accessibilityRole="button" onPress={()=>navigation.navigate('EventEditor',{orgId:orgId!})}><Text style={styles.createText}>＋  Create an event draft</Text></Pressable>:<Text style={styles.permissionNote}>Your {selected?.role.replaceAll('_',' ').toLowerCase()} membership can view its events. Editing requires an organizer or event manager role.</Text>}
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{selected&&['OWNER','ADMIN'].includes(selected.role)?<Pressable style={styles.secondaryAction} accessibilityRole="button" onPress={()=>navigation.navigate('OrganizerProfileEditor',{orgId:selected.orgId,slug:selected.orgSlug})}><Text style={styles.secondaryText}>Edit organization profile & branding</Text></Pressable>:null}
      {selected&&canEdit&&<Pressable style={styles.secondaryAction} accessibilityRole="button" onPress={()=>navigation.navigate('CreatorReview',{orgId:selected.orgId,orgName:selected.orgName})}><Text style={styles.secondaryText}>Creator media · review status ›</Text></Pressable>}
      {selected&&canEdit&&<Pressable style={styles.secondaryAction} accessibilityRole="button" onPress={()=>navigation.navigate('PromotionOverview',{orgId:selected.orgId})}><Text style={styles.secondaryText}>Promotions · campaign history ›</Text></Pressable>}</View>
      {selected&&organizerWebLinks(selected.orgId,selected.role).length>0&&<View style={{gap:6}}>
        <Text style={styles.sectionLabel}>BUSINESS TOOLS · WEB PORTAL</Text>
        <Text style={styles.permissionNote}>These advanced tools open the secure web workspace for {selected.orgName}. You may need to sign in there.</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{organizerWebLinks(selected.orgId,selected.role).map(link=><Pressable key={link.key} accessibilityRole="button" accessibilityLabel={link.label+' (opens web portal)'} onPress={()=>void openWeb(link.path)} style={styles.secondaryAction}><Text style={styles.secondaryText}>{link.label} ↗</Text></Pressable>)}</View>
      </View>}
      {selected&&canEdit&&user&&<NativeBroadcastPanel key={user.id+':'+selected.orgId} owner={user.id} orgId={selected.orgId} events={visibleEvents} openWeb={()=>void openWeb('/organizer?tab=studio&orgId='+encodeURIComponent(selected.orgId))}/>}
      <Text style={styles.sectionLabel}>MANAGE EVENTS</Text>
      {listError?<View style={styles.alert}><Text style={styles.error} accessibilityRole="alert">{listError}</Text><Pressable accessibilityRole="button" onPress={()=>void load(1,true)} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View>:null}
      {loading?<ActivityIndicator color={theme.colors.primary} style={styles.loader}/>:null}
    </>:!orgLoading?<View style={styles.empty}><Text style={styles.emptyTitle}>Start with an organizer profile</Text><Text style={styles.emptyBody}>You need an organization or creator profile before publishing events. Set it up here in the native app and complete any required verification afterwards.</Text>
      <Pressable accessibilityRole="button" style={styles.create} onPress={()=>navigation.navigate('CreateOrganizer')}><Text style={styles.createText}>Create organizer profile</Text></Pressable>
      <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={()=>void refreshOrgs()}><Text style={styles.secondaryText}>Refresh my organizations</Text></Pressable>
    </View>:null}
  </View>
  return <FlatList style={styles.screen} contentContainerStyle={styles.content}
    data={visibleEvents} keyExtractor={item=>item.id}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void onRefresh()} tintColor={theme.colors.primary}/>}
    ListHeaderComponent={header}
    ListEmptyComponent={scopeReady?<View style={styles.empty}><Text style={styles.emptyTitle}>No events yet</Text><Text style={styles.emptyBody}>Your organization's drafts and published events will appear here when created.</Text></View>:null}
    renderItem={({item})=><View style={styles.event}>
      <View style={styles.eventMain}>
        {item.coverImageUrl && absoluteUrl(item.coverImageUrl)?<Image source={{uri:absoluteUrl(item.coverImageUrl)!}} style={styles.eventImage} accessibilityLabel={item.title+' artwork'}/>:<View style={[styles.eventImage,styles.eventImagePlaceholder]}><Text style={styles.imagePlaceholderText}>✦</Text></View>}
        <View style={styles.eventInfo}><Text numberOfLines={2} style={styles.eventTitle}>{item.title}</Text><Text style={styles.eventDate}>{formatDate(item.startsAt)}</Text>
          <View style={styles.badge}><Text style={styles.badgeText}>{item.status.replaceAll('_',' ')} · {item.visibility.replaceAll('_',' ')}</Text></View>
        </View>
      </View>
      <View style={styles.eventActions}><Pressable accessibilityRole="button" style={styles.actionPrimary} onPress={()=>navigation.navigate('EventManagement',{orgId:orgId!,eventId:item.id})}><Text style={styles.actionPrimaryText}>Manage</Text></Pressable>
        {canEdit?<Pressable style={styles.actionSecondary} accessibilityRole="button" accessibilityLabel={'Edit '+item.title}
          onPress={()=>navigation.navigate('EventEditor',{orgId:orgId!,eventId:item.id})}><Text style={styles.actionSecondaryText}>Edit details</Text></Pressable>:null}
        <Pressable style={styles.actionSecondary} accessibilityRole="button" accessibilityLabel={'Preview '+item.title}
          onPress={()=>navigation.navigate('EventDetail',{eventId:item.id})}><Text style={styles.actionSecondaryText}>Preview event</Text></Pressable>
      </View>
    </View>}
    ListFooterComponent={scopeReady&&hasMore?<View style={{gap:8}}>
      {pageError?<Text accessibilityRole="alert" style={styles.error}>{pageError}</Text>:null}
      <Pressable accessibilityRole="button" accessibilityState={{disabled:loadingMore,busy:loadingMore}} disabled={loadingMore} onPress={()=>void load(page+1,false)} style={styles.loadMore}><Text style={styles.loadMoreText}>{loadingMore?'Loading…':pageError?'Retry loading more events':'Load more events'}</Text></Pressable>
    </View>:null}
  />
}
/** Private projection only: no provider credentials or simulated start controls. */
type NativeInvitationRoster={page:number;pageSize:number;hasMore:boolean;items:{id:string;displayName:string;email:string;state:'ACTIVE'|'REVOKED'|'EXPIRED';accountEligible:boolean}[]}
function NativeInvitationRosterPanel({id,owner,refresh,busy,onSelect}:{id:string;owner:string;refresh:string;busy:boolean;onSelect:(email:string)=>void}){
 const styles=useAdaptiveStyles(baseStyles)
 const [page,setPage]=useState(1),[data,setData]=useState<NativeInvitationRoster|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0)
 useFocusEffect(useCallback(()=>{
  const controller=new AbortController();let alive=true;setData(null);setError('')
  void api.organizer.broadcastInvitationRoster(id,owner,page,controller.signal).then(value=>{
   const result=value as NativeInvitationRoster|null
   if(!result||result.page!==page||result.pageSize!==20||typeof result.hasMore!=='boolean'||!Array.isArray(result.items)||result.items.length>20||result.items.some(row=>!row||typeof row.id!=='string'||typeof row.displayName!=='string'||typeof row.email!=='string'||!['ACTIVE','REVOKED','EXPIRED'].includes(row.state)||typeof row.accountEligible!=='boolean'))throw Error('Invitation roster could not be verified.')
   if(alive&&!controller.signal.aborted)setData(result)
  }).catch(e=>{if(alive&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Invitation roster unavailable.')})
  return()=>{alive=false;controller.abort();setData(null)}
 },[id,owner,page,refresh,reload]))
 return <View style={styles.event}>
  <Text style={styles.eventTitle}>Invited accounts</Text>
  <Pressable accessibilityRole="button" disabled={busy} style={styles.actionSecondary} onPress={()=>setReload(v=>v+1)}><Text style={styles.actionSecondaryText}>Refresh roster</Text></Pressable>
  {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:!data?<ActivityIndicator color={theme.colors.primary}/>:data.items.length===0?<Text style={styles.permissionNote}>No invitations on this page.</Text>:data.items.map(row=><View key={row.id} style={{gap:4}}><Text style={styles.eventTitle}>{row.displayName}</Text><Text style={styles.permissionNote}>{row.email}</Text><Text style={styles.permissionNote}>{row.state}{!row.accountEligible?' · Account not eligible':''}</Text><Pressable accessibilityRole="button" disabled={busy} style={styles.actionSecondary} onPress={()=>onSelect(row.email)}><Text style={styles.actionSecondaryText}>Select account</Text></Pressable></View>)}
  {data&&<View style={styles.eventActions}><Pressable accessibilityRole="button" disabled={busy||page<=1} style={styles.actionSecondary} onPress={()=>setPage(v=>v-1)}><Text style={styles.actionSecondaryText}>Previous</Text></Pressable><Text style={styles.permissionNote}>Page {page}</Text><Pressable accessibilityRole="button" disabled={busy||!data.hasMore} style={styles.actionSecondary} onPress={()=>setPage(v=>v+1)}><Text style={styles.actionSecondaryText}>Next</Text></Pressable></View>}
 </View>
}

function NativeBroadcastPanel({owner,orgId,events,openWeb}:{owner:string;orgId:string;events:OrganizerEventCard[];openWeb:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)
 const [expanded,setExpanded]=useState(false),[rows,setRows]=useState<NativeStudioBroadcast[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [page,setPage]=useState(1),[hasMore,setHasMore]=useState(false),[paginationAvailable,setPaginationAvailable]=useState(true)
 const [draft,setDraft]=useState(BLANK_STUDIO_SCHEDULE),[scheduling,setScheduling]=useState(false)
 const [invitationId,setInvitationId]=useState<string|null>(null),[invitationEmail,setInvitationEmail]=useState('')
 const [prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const eligibleEvents=events.filter(event=>canScheduleNativeBroadcast(event.status))
 const active=useRef(false),revision=useRef(0),controller=useRef<AbortController|null>(null),mutating=useRef(false)
 const load=useCallback(async(requested=1)=>{
  if(!active.current||mutating.current)return
  const rev=++revision.current
  controller.current?.abort()
  const c=new AbortController();controller.current=c
  setBusy(true);setRows(null);setError('')
  try{
   const result=nativeStudioPage(await api.organizer.broadcasts(orgId,owner,c.signal,requested),requested)
   if(active.current&&revision.current===rev&&!c.signal.aborted){setRows(result.items);setPage(result.page);setHasMore(result.hasMore);setPaginationAvailable(result.paginationAvailable)}
  }catch(e){if(active.current&&revision.current===rev&&!c.signal.aborted)setError(e instanceof Error?e.message:'Broadcasts unavailable.')}
  finally{if(active.current&&revision.current===rev)setBusy(false)}
 },[orgId,owner])
 useFocusEffect(useCallback(()=>{
  active.current=true;setPrompt(null);setNotice('');setInvitationId(null);setInvitationEmail('');setBusy(mutating.current);if(expanded&&!mutating.current)void load()
  return()=>{active.current=false;revision.current++;controller.current?.abort();setPrompt(null);setRows(null)}
 },[expanded,load]))
 const schedule=async()=>{
  if(!active.current||mutating.current||busy||rows===null)return
  setError('');setNotice('')
  let payload:ReturnType<typeof nativeSchedulePayload>
  try{payload=nativeSchedulePayload(draft,eligibleEvents,owner)}
  catch(e){setError(e instanceof Error?e.message:'Check schedule details.');return}
  const rev=revision.current
  mutating.current=true;setBusy(true);controller.current?.abort();setScheduling(false);setDraft(BLANK_STUDIO_SCHEDULE)
  try{
   const result=await api.organizer.scheduleBroadcast(payload)
   if(!nativeScheduleAcknowledged(result,payload.eventId))throw Error('Schedule not confirmed. Refresh status before creating another.')
   if(active.current&&revision.current===rev){setDraft(BLANK_STUDIO_SCHEDULE);setScheduling(false);setNotice('Broadcast scheduled. No actual video or payment has started.')}
  }catch(e){if(active.current&&revision.current===rev){setScheduling(false);setError((e instanceof Error?e.message:'Schedule outcome unknown.')+' Review broadcast status before trying again.')}}
  finally{
   mutating.current=false
   if(active.current){setBusy(false);setRows(null);if(revision.current!==rev)void load()}
  }
 }
 const changeInvitation=(row:NativeStudioBroadcast,action:'GRANT'|'REVOKE')=>{
  const email=invitationEmail.trim().toLowerCase(),rev=revision.current
  if(!active.current||mutating.current||busy||!email||row.accessPolicy!=='INVITED'||invitationId!==row.id)return
  setPrompt({title:action==='GRANT'?'Grant viewing access?':'Revoke viewing access?',description:email+' · '+(action==='GRANT'?'Grant access subject to event admission. An in-app notification is created; no external message or payment is sent.':'Revoke this invitation and its existing playback sessions.'),confirmLabel:action==='GRANT'?'Grant access':'Revoke access',destructive:action==='REVOKE',onConfirm:()=>{setPrompt(null);void (async()=>{
    if(!active.current||mutating.current||revision.current!==rev)return
    mutating.current=true;setBusy(true);setError('');setNotice('')
    try{
     const result=await api.organizer.changeBroadcastInvitation(row.id,owner,email,action)
     if(result.state!==(action==='GRANT'?'ACTIVE':'REVOKED'))throw Error('Invitation change not confirmed.')
     if(active.current&&revision.current===rev){setInvitationEmail('');setNotice(action==='GRANT'?'Viewing access granted.':'Viewing access revoked.')}
    }catch(e){if(active.current&&revision.current===rev)setError(e instanceof Error?e.message:'Invitation change unavailable.')}
    finally{mutating.current=false;if(active.current){setBusy(false);if(revision.current!==rev)void load()}}
   })()}})
 }
 const stop=(row:NativeStudioBroadcast)=>{
  const rev=revision.current
  if(!active.current||mutating.current||!canRequestNativeStreamStop(row))return
  setPrompt({title:'Request broadcast stop?',description:'A stop request is not proof that video delivery has ended. The provider must independently confirm disconnection.',confirmLabel:'Request stop',destructive:true,onConfirm:()=>{setPrompt(null);void (async()=>{
    if(!active.current||mutating.current||revision.current!==rev)return
    mutating.current=true;setBusy(true);setError('');setNotice('')
    try{
     const result=await api.organizer.requestBroadcastStop(row.id,owner)
     const acknowledgement=nativeStreamStopNotice(result.state)
     if(active.current&&revision.current===rev)setNotice(acknowledgement)
    }catch(e){if(active.current&&revision.current===rev)setError(e instanceof Error?e.message:'Stop request outcome unknown. Refresh before retrying.')}
    finally{
     mutating.current=false
     if(active.current){setBusy(false);setRows(null);if(revision.current!==rev)void load()}
    }
   })()}})
 }
 return <View style={styles.alert}>
  <ActionDialog prompt={prompt} onDismiss={()=>setPrompt(null)} busy={busy}/>
  <Text style={styles.emptyTitle}>Streaming Studio</Text>
  <Text style={styles.permissionNote}>Schedule broadcasts, review status and request a provider stop. Live delivery and payment availability remain subject to provider certification.</Text>
  <View style={styles.eventActions}>
   <Pressable accessibilityRole="button" accessibilityState={{expanded,disabled:busy}} disabled={busy} style={styles.actionSecondary} onPress={()=>setExpanded(v=>!v)}><Text style={styles.actionSecondaryText}>{expanded?'Hide broadcasts':'Manage broadcasts'}</Text></Pressable>
   <Pressable accessibilityRole="button" style={styles.actionSecondary} onPress={openWeb}><Text style={styles.actionSecondaryText}>Web studio ↗</Text></Pressable>
  </View>
  {expanded&&<>
   {notice?<Text accessibilityLiveRegion="polite" style={styles.permissionNote}>{notice}</Text>:null}
   {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{disabled:busy}} style={styles.actionSecondary} onPress={()=>void load()}><Text style={styles.actionSecondaryText}>{busy?'Working…':'Refresh status'}</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityState={{expanded:scheduling,disabled:busy||rows===null}} disabled={busy||rows===null} style={styles.actionSecondary} onPress={()=>setScheduling(v=>!v)}><Text style={styles.actionSecondaryText}>{scheduling?'Hide schedule form':'Schedule a broadcast'}</Text></Pressable>
   {scheduling&&<View style={styles.event}>
    <Text style={styles.eventTitle}>Select an event</Text>
    <Text style={styles.permissionNote}>Choose from the loaded organization events. Load more events below if necessary.</Text>
    {eligibleEvents.length===0?<Text style={styles.permissionNote}>No eligible loaded events.</Text>:null}
    {eligibleEvents.map(event=><Pressable key={event.id} accessibilityRole="radio" accessibilityState={{checked:draft.eventId===event.id,disabled:busy}} disabled={busy} style={[styles.orgChip,draft.eventId===event.id&&styles.orgActive]} onPress={()=>setDraft(v=>({...v,eventId:event.id}))}><Text style={styles.orgName}>{event.title}</Text><Text style={styles.orgRole}>{event.status}</Text></Pressable>)}
    <Text style={styles.sectionLabel}>BROADCAST TITLE</Text>
    <TextInput accessibilityLabel="Broadcast title" editable={!busy} style={styles.studioInput} value={draft.title} maxLength={140} onChangeText={title=>setDraft(v=>({...v,title}))}/>
    <Text style={styles.sectionLabel}>ACCESS POLICY</Text>
    <View style={styles.orgs}>{STUDIO_ACCESS_POLICIES.map(policy=><Pressable key={policy} accessibilityRole="radio" accessibilityState={{checked:draft.accessPolicy===policy,disabled:busy}} disabled={busy} style={[styles.orgChip,draft.accessPolicy===policy&&styles.orgActive]} onPress={()=>setDraft(v=>({...v,accessPolicy:policy}))}><Text style={styles.orgName}>{policy.replaceAll('_',' ')}</Text></Pressable>)}</View>
    {draft.accessPolicy==='PAID'&&<>
     <Text style={styles.sectionLabel}>PASS PRICE (GH₵)</Text><TextInput accessibilityLabel="Pass price in Ghana cedis" editable={!busy} keyboardType="decimal-pad" style={styles.studioInput} value={draft.price} onChangeText={price=>setDraft(v=>({...v,price}))}/>
     <Text style={styles.sectionLabel}>REPLAY PRICE (OPTIONAL)</Text><TextInput accessibilityLabel="Optional replay price in Ghana cedis" editable={!busy} keyboardType="decimal-pad" style={styles.studioInput} value={draft.replayPrice} onChangeText={replayPrice=>setDraft(v=>({...v,replayPrice}))}/>
    </>}
    <Text style={styles.sectionLabel}>VIEWER CAPACITY</Text><TextInput accessibilityLabel="Viewer capacity" editable={!busy} keyboardType="number-pad" style={styles.studioInput} value={draft.capacity} onChangeText={capacity=>setDraft(v=>({...v,capacity}))}/>
    <Text style={styles.permissionNote}>50–20,000 viewers. Paid prices are scheduling metadata only; this does not collect money or start a stream. Concurrent capacity has not been certified.</Text>
    {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
    <Pressable accessibilityRole="button" disabled={busy||rows===null||!draft.eventId} accessibilityState={{disabled:busy||rows===null||!draft.eventId}} style={styles.create} onPress={()=>void schedule()}><Text style={styles.createText}>Save broadcast schedule</Text></Pressable>
   </View>}
   {busy?<ActivityIndicator color={theme.colors.primary}/>:null}
   {rows?.length===0?<Text style={styles.permissionNote}>{page===1?'No broadcasts recorded.':'No broadcasts on this page.'}</Text>:null}
   {rows?.map(row=><View key={row.id} style={styles.event}>
    <Text style={styles.eventTitle}>{row.title}</Text><Text style={styles.eventDate}>{row.event.title}</Text>
    <Text style={styles.permissionNote}>{nativeStreamStatus(row)}</Text>
    {row.providerBound&&row.accessPolicy==='FREE'&&<PrivateStreamStart key={owner+':'+row.id} id={row.id} owner={owner} busy={busy}/> }
    {row.providerBound&&row.accessPolicy==='FREE'&&row.stopState==='STOPPED'&&<PrivateRecordingStudio key={'recording:'+owner+':'+row.id} id={row.id} owner={owner} busy={busy}/>} 
    {row.accessPolicy==='INVITED'&&<><Pressable accessibilityRole="button" accessibilityState={{expanded:invitationId===row.id,disabled:busy}} disabled={busy} style={styles.actionSecondary} onPress={()=>{setInvitationId(v=>v===row.id?null:row.id);setInvitationEmail('');setNotice('')}}><Text style={styles.actionSecondaryText}>Viewer access</Text></Pressable>{invitationId===row.id&&<View style={{gap:8}}><Text style={styles.permissionNote}>Use a registered verified email. Private events also require event admission. An in-app invitation appears in the viewer's notifications; no email or SMS is sent.</Text><TextInput accessibilityLabel="Invited viewer email" autoCapitalize="none" keyboardType="email-address" autoCorrect={false} maxLength={254} editable={!busy} style={styles.studioInput} value={invitationEmail} onChangeText={setInvitationEmail}/><View style={styles.eventActions}><Pressable accessibilityRole="button" disabled={busy||!invitationEmail.trim()} accessibilityState={{disabled:busy||!invitationEmail.trim()}} style={styles.actionSecondary} onPress={()=>changeInvitation(row,'GRANT')}><Text style={styles.actionSecondaryText}>Grant access</Text></Pressable><Pressable accessibilityRole="button" disabled={busy||!invitationEmail.trim()} accessibilityState={{disabled:busy||!invitationEmail.trim()}} style={styles.actionSecondary} onPress={()=>changeInvitation(row,'REVOKE')}><Text style={styles.error}>Revoke access</Text></Pressable></View><NativeInvitationRosterPanel key={owner+":"+row.id} id={row.id} owner={owner} refresh={notice} busy={busy} onSelect={email=>{setInvitationEmail(email);setNotice('')}}/></View>}</>}
    {canRequestNativeStreamStop(row)?<Pressable accessibilityRole="button" accessibilityLabel={'Request stop for '+row.title} accessibilityState={{disabled:busy}} disabled={busy} style={styles.actionSecondary} onPress={()=>stop(row)}><Text style={styles.error}>Request stop</Text></Pressable>:null}
   </View>)}
   {rows!==null&&paginationAvailable&&<View style={styles.eventActions}>
    <Pressable accessibilityRole="button" accessibilityLabel="Previous broadcast page" accessibilityState={{disabled:busy||page<=1}} disabled={busy||page<=1} style={styles.actionSecondary} onPress={()=>void load(page-1)}><Text style={styles.actionSecondaryText}>Previous</Text></Pressable>
    <Text style={styles.permissionNote} accessibilityLiveRegion="polite">Page {page}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Next broadcast page" accessibilityState={{disabled:busy||!hasMore}} disabled={busy||!hasMore} style={styles.actionSecondary} onPress={()=>void load(page+1)}><Text style={styles.actionSecondaryText}>Next</Text></Pressable>
   </View>}
   {rows!==null&&!paginationAvailable&&<Text style={styles.permissionNote}>Older broadcast pages require the updated server.</Text>}
  </>}
 </View>
}
const baseStyles=StyleSheet.create({
  studioInput:{minHeight:44,borderWidth:1,borderColor:theme.colors.border,borderRadius:10,paddingHorizontal:10,paddingVertical:8,color:theme.colors.text,fontSize:16},
  screen:{flex:1,backgroundColor:theme.colors.bg},content:{paddingHorizontal:10,paddingTop:10,paddingBottom:24},
  header:{gap:8,marginBottom:6},hero:{backgroundColor:mobileDesign.forestDeep,padding:12,borderRadius:14,marginBottom:8,overflow:'hidden',shadowColor:mobileDesign.forestDeep,shadowOpacity:.19,shadowRadius:19,shadowOffset:{width:0,height:10},elevation:5},
  kicker:{color:'#aee7d7',fontSize:10,fontWeight:'900',letterSpacing:1.2},heroTitle:{color:'#fff',fontSize:20,lineHeight:26,fontWeight:'800',marginTop:0,letterSpacing:-.5},
  heroSub:{color:'#e4f4ef',fontSize:13,lineHeight:19,marginTop:4},
  sectionLabel:{fontSize:11,fontWeight:'900',letterSpacing:1,color:theme.colors.textMuted,marginTop:8},
  orgs:{flexDirection:'row',flexWrap:'wrap',gap:8},orgChip:{borderWidth:1,borderColor:theme.colors.border,backgroundColor:'#fff',borderRadius:10,minHeight:44,paddingHorizontal:10,paddingVertical:6,maxWidth:'100%'},
  orgActive:{borderColor:theme.colors.primary,backgroundColor:theme.web.tealSoft},
  orgName:{fontSize:12,fontWeight:'800',color:theme.colors.text},orgNameActive:{color:theme.colors.primary},
  orgRole:{fontSize:10,fontWeight:'700',color:theme.colors.textMuted,marginTop:4},orgRoleActive:{color:theme.colors.primary},
  overview:{gap:8},overviewBanner:{backgroundColor:'#102b34',overflow:'hidden',borderRadius:16,padding:14,gap:3},overviewLabel:{color:'#b7f5e9',fontSize:11,fontWeight:'700',letterSpacing:.5},overviewValue:{color:'#fff',fontSize:28,fontWeight:'800',lineHeight:34},overviewSub:{color:'#e4f4ef',fontSize:13},
  progressCard:{padding:10,borderRadius:12,backgroundColor:'#fff',borderWidth:1,borderColor:theme.colors.border,gap:7},progressHeading:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:5},progressTrack:{height:6,borderRadius:6,overflow:'hidden',backgroundColor:mobileDesign.mintSoft,flexDirection:'row'},progressFill:{backgroundColor:mobileDesign.emerald,borderRadius:6},
  summaryRow:{flexDirection:'row',flexWrap:'wrap',gap:8},stats:{flex:1,minWidth:84,padding:10,borderRadius:12,backgroundColor:'#fff',borderWidth:1,borderColor:theme.colors.border},
  statNumber:{marginTop:5,fontSize:20,fontWeight:'900',color:theme.colors.text},statCaption:{fontSize:11,color:theme.colors.textMuted,marginTop:4},
  create:{backgroundColor:theme.colors.primary,borderRadius:10,minHeight:44,paddingHorizontal:12,alignItems:'center',justifyContent:'center'},
  createText:{fontSize:14,fontWeight:'900',color:'#fff'},permissionNote:{fontSize:12,color:theme.colors.textMuted,lineHeight:19},
  loader:{marginVertical:20},error:{fontSize:12,lineHeight:19,color:theme.colors.danger},alert:{padding:12,backgroundColor:'#fff',borderRadius:12,gap:9},
  retry:{alignSelf:'flex-start',paddingHorizontal:14,paddingVertical:10,backgroundColor:theme.web.tealSoft,borderRadius:10},retryText:{color:theme.colors.primary,fontWeight:'800'},
  empty:{borderWidth:1,borderColor:theme.colors.border,backgroundColor:'#fff',borderRadius:12,padding:10,gap:8,marginVertical:8},
  emptyTitle:{fontSize:17,fontWeight:'900',color:theme.colors.text},emptyBody:{fontSize:12,lineHeight:20,color:theme.colors.textMuted},
  secondaryAction:{minHeight:45,alignItems:'center',justifyContent:'center'},secondaryText:{color:theme.colors.primary,fontWeight:'800'},
  event:{borderWidth:1,borderColor:theme.colors.border,backgroundColor:'#fff',borderRadius:12,marginBottom:8,padding:10,gap:8,shadowColor:mobileDesign.shadow,shadowOpacity:.05,shadowRadius:12,shadowOffset:{width:0,height:7},elevation:2},
  eventMain:{flexDirection:'row',gap:8},eventImage:{height:72,width:72,borderRadius:10,backgroundColor:theme.colors.border},
  eventImagePlaceholder:{justifyContent:'center',alignItems:'center',backgroundColor:theme.web.tealSoft},imagePlaceholderText:{fontSize:29,color:theme.colors.primary},
  eventInfo:{flex:1,minWidth:0,justifyContent:'center',gap:5},eventTitle:{fontWeight:'900',fontSize:15,lineHeight:21,color:theme.colors.text},
  eventDate:{fontSize:11,color:theme.colors.textMuted},badge:{backgroundColor:theme.web.tealSoft,alignSelf:'flex-start',borderRadius:9,paddingHorizontal:8,paddingVertical:5},
  badgeText:{fontSize:10,fontWeight:'800',color:theme.colors.primary},eventActions:{flexDirection:'row',flexWrap:'wrap',gap:6},
  actionPrimary:{flex:1,minWidth:76,minHeight:44,borderRadius:10,justifyContent:'center',alignItems:'center',backgroundColor:theme.colors.primary},
  actionPrimaryText:{color:'#fff',fontWeight:'800',fontSize:12},
  actionSecondary:{flex:1,minWidth:76,minHeight:44,borderRadius:10,justifyContent:'center',alignItems:'center',borderColor:theme.colors.border,borderWidth:1},
  actionSecondaryText:{color:theme.colors.text,fontWeight:'800',fontSize:12},
  loadMore:{minHeight:44,borderRadius:10,backgroundColor:'#fff',borderWidth:1,borderColor:theme.colors.border,alignItems:'center',justifyContent:'center'},
  loadMoreText:{color:theme.colors.primary,fontWeight:'900'},fullStudio:{padding:16,alignItems:'center',marginTop:4},fullStudioText:{color:theme.colors.primary,fontSize:12,fontWeight:'800',textAlign:'center'},
})
