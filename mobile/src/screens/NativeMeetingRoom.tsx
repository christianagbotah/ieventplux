/**
 * LiveKit native SFU room for custom Expo development/release builds.
 * This module is loaded only after an explicit Join gesture and must not be
 * imported on startup in Expo Go: Expo Go lacks the WebRTC native modules.
 */
import { useCallback, useEffect, useMemo, useRef,useState } from 'react'
import {
  ActivityIndicator, FlatList, Linking,Platform,Pressable,findNodeHandle,NativeModules, Share, StyleSheet, Text, TextInput, View, ScrollView, useWindowDimensions,
} from 'react-native'
import {useCameraPermissions,useMicrophonePermissions} from 'expo-camera'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  AudioSession, LiveKitRoom, VideoTrack, isTrackReference, useLocalParticipant,
  registerGlobals, useParticipants, useRoomContext, useTracks,
  type TrackReferenceOrPlaceholder,
} from '@livekit/react-native'
import {ScreenCapturePickerView} from '@livekit/react-native-webrtc'
import { Track, RoomEvent, ConnectionQuality } from 'livekit-client'
import { api, ApiClientError, absoluteUrl } from '../api/client'
import type { NativeMeetingScreenProps } from '../navigation'
import {meetingConnectionLabel,shouldStopMeetingStartup,MEETING_STARTUP_TIMEOUT_MS} from '../lib/meeting-connection-state'
import {inCallInvitePath} from '../lib/in-call-invitation'
import {meetingTrackKey,orderedMeetingTracks,meetingTileWidth} from '../lib/meeting-track-layout'
import {WaitingGuests} from '../components/WaitingGuests'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import {useSession} from '../store/session'
import {FeedbackDialog} from '../components/FeedbackDialog'
import {ensureDevicePermission} from '../lib/meeting-device-access'
import Svg,{Path,Rect} from 'react-native-svg'
import { theme } from '../theme'
import {PremiumBackdrop,mobileDesign} from '../ui/PremiumUI'

registerGlobals()

type DeviceKind = 'camera' | 'microphone' | 'screen'
const VISIBLE_TILES = 8
// Disabled in ordinary builds until signed-device ReplayKit acceptance passes.
const IOS_REPLAYKIT_QA=process.env.EXPO_PUBLIC_IEVENTPLUX_IOS_REPLAYKIT_QA==='yes'

function ControlGlyph({kind,off=false}:{kind:DeviceKind|'leave';off?:boolean}){
 const stroke=kind==='leave'?'#fff':'#0e5b4d'
 return <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden>
  {kind==='microphone'?<><Rect x="9" y="3" width="6" height="12" rx="3"/><Path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"/></>:kind==='camera'?<><Rect x="3" y="6" width="13" height="12" rx="3"/><Path d="m16 10 5-3v10l-5-3"/></>:kind==='screen'?<><Rect x="3" y="4" width="18" height="13" rx="2"/><Path d="M12 17v4m-4 0h8"/></>:<Path d="M3 14c0-7 18-7 18 0v3l-5 1-2-4h-4l-2 4-5-1z"/>}
  {off?<Path d="m3 3 18 18" strokeWidth={2.3}/>:null}
 </Svg>
}

function RoomControls({ onLeave,voiceOnly=false,screenAllowed=false }: { onLeave: () => void;voiceOnly?:boolean;screenAllowed?:boolean }) {
  const room = useRoomContext()
  const { isCameraEnabled, isMicrophoneEnabled,isScreenShareEnabled } = useLocalParticipant()
  const [working, setWorking] = useState<DeviceKind | null>(null)
  const [error, setError] = useState(''),[sharePrompt,setSharePrompt]=useState<ActionPrompt|null>(null)
  const [,requestCamera,readCamera] = useCameraPermissions()
  const [,requestMicrophone,readMicrophone] = useMicrophonePermissions()

  const screenCaptureRef=useRef(null)
  const iosScreenShare=Platform.OS==='ios'&&IOS_REPLAYKIT_QA
  const screenSupported=Platform.OS==='android'||iosScreenShare
  const lock=useRef(false)
  const toggle = async (kind: DeviceKind) => {
    if (lock.current) return
    lock.current=true;setWorking(kind)
    setError('')
    try {
      if (kind === 'microphone') {
        const turnOn=!room.localParticipant.isMicrophoneEnabled
        if(turnOn){
          const permission=await ensureDevicePermission(readMicrophone,requestMicrophone)
          if(!permission.granted)throw new Error('Microphone permission denied. Enable it in app settings to speak.')
        }
        await room.localParticipant.setMicrophoneEnabled(turnOn)
      } else if(kind==='screen'){
        if(!screenAllowed||voiceOnly||!screenSupported)throw Error('Screen sharing is unavailable in this room.');const turnOn=!room.localParticipant.isScreenShareEnabled;if(turnOn&&iosScreenShare){const tag=findNodeHandle(screenCaptureRef.current);const picker=NativeModules.LKRNScreenCapturePickerViewManager;if(tag==null||typeof picker?.show!=='function')throw Error('This build does not contain the iOS screen capture picker.');await picker.show(tag)}await room.localParticipant.setScreenShareEnabled(turnOn,{audio:false})
      } else {
        const turnOn=!room.localParticipant.isCameraEnabled
        if(turnOn){
          const permission=await ensureDevicePermission(readCamera,requestCamera)
          if(!permission.granted)throw new Error('Camera permission denied. Enable it in app settings to show video.')
        }
        await room.localParticipant.setCameraEnabled(turnOn)
      }
    } catch(reason) {
      setError(reason instanceof Error?reason.message:kind==='camera'
        ? 'Camera could not start. Allow camera permission in app settings and retry.'
        :kind==='screen'?'Screen sharing could not start. Check the system screen capture prompt and retry.':'Microphone could not start. Allow microphone permission in app settings and retry.')
    } finally {
      lock.current=false;setWorking(null);setSharePrompt(null)
    }
  }
  return <View style={styles.controls}>
    <FeedbackDialog error={error} blocked={!!sharePrompt} onDismiss={()=>setError('')}/>{error?<Pressable accessibilityRole="button" onPress={()=>void Linking.openSettings().catch(()=>setError('Open system settings and allow iEventPlux camera and microphone access.'))}><Text style={styles.pageText}>Open device permissions</Text></Pressable>:null}
    <View style={styles.buttonRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={isMicrophoneEnabled?'Mute microphone':'Turn on microphone'}
        disabled={working!==null} onPress={()=>void toggle('microphone')}
        style={[styles.controlButton,!isMicrophoneEnabled&&styles.controlOff]}>
        {working==='microphone'?<ActivityIndicator color={mobileDesign.emerald}/>:<>
          <ControlGlyph kind="microphone" off={!isMicrophoneEnabled}/>
          <Text style={styles.controlText}>{isMicrophoneEnabled?'Mute':'Unmute'}</Text>
        </>}
      </Pressable>
      {!voiceOnly&&<Pressable accessibilityRole="button" accessibilityLabel={isCameraEnabled?'Turn off camera':'Turn on camera'}
        disabled={working!==null} onPress={()=>void toggle('camera')}
        style={[styles.controlButton,!isCameraEnabled&&styles.controlOff]}>
        {working==='camera'?<ActivityIndicator color={mobileDesign.emerald}/>:<>
          <ControlGlyph kind="camera" off={!isCameraEnabled}/>
          <Text style={styles.controlText}>{isCameraEnabled?'Video off':'Video on'}</Text>
        </>}
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Leave the meeting"
        onPress={onLeave} style={[styles.controlButton,styles.leave]}>
        <ControlGlyph kind="leave"/><Text style={styles.leaveText}>Leave</Text>
      </Pressable>
    {screenAllowed&&!voiceOnly&&screenSupported?<Pressable accessibilityRole="button" disabled={working!==null} onPress={()=>{if(isScreenShareEnabled)void toggle('screen');else setSharePrompt({title:'Share your screen?',description:'Other meeting participants can see the screen you select. Close private information first. Your phone will ask you to confirm screen capture.',confirmLabel:'Continue to system prompt',onConfirm:()=>void toggle('screen')})}} style={styles.controlButton}><ControlGlyph kind="screen"/><Text style={styles.controlText}>{working==='screen'?'Working…':isScreenShareEnabled?'Stop screen sharing':'Share screen'}</Text></Pressable>:null}</View>
    {screenAllowed&&!voiceOnly&&iosScreenShare?<ScreenCapturePickerView ref={screenCaptureRef}/>:null}
    <ActionDialog prompt={sharePrompt} busy={working!==null} onDismiss={()=>setSharePrompt(null)}/>
  </View>
}

function ConnectionStatus(){const room=useRoomContext();const [state,setState]=useState(String(room.state)),[quality,setQuality]=useState(String(room.localParticipant.connectionQuality));useEffect(()=>{const change=()=>setState(String(room.state)),q=()=>setQuality(String(room.localParticipant.connectionQuality));room.on(RoomEvent.ConnectionStateChanged,change);room.on(RoomEvent.ConnectionQualityChanged,q);change();q();return()=>{room.off(RoomEvent.ConnectionStateChanged,change);room.off(RoomEvent.ConnectionQualityChanged,q)}},[room]);const poor=quality===ConnectionQuality.Poor||quality===ConnectionQuality.Lost;return <View style={{paddingHorizontal:15,paddingVertical:6}}><Text accessibilityLiveRegion="polite" style={styles.pageText}>{state==='reconnecting'?'Reconnecting — keep this room open.':state==='connected'?(poor?'Weak connection — turn off video for better audio.':'Connection: '+quality):'Connection: '+state}</Text></View>}

function ParticipantTiles() {
  const participants = useParticipants()
  const {width}=useWindowDimensions()
  const [roomWidth,setRoomWidth]=useState(0)
  const tileWidth=meetingTileWidth(roomWidth||width)
  const tracks = useTracks([
    { source: Track.Source.Camera, withPlaceholder: true },
    { source: Track.Source.ScreenShare, withPlaceholder: false },
  ], {onlySubscribed:false})
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(tracks.length / VISIBLE_TILES))
  const current = Math.min(page, pages - 1)
  const selected = useMemo(() =>
    orderedMeetingTracks(tracks).slice(current * VISIBLE_TILES, current * VISIBLE_TILES + VISIBLE_TILES),
  [tracks, current])
  const renderTile = ({ item }: { item: TrackReferenceOrPlaceholder }) => (
    <View style={[styles.tile,{width:tileWidth}]}>
      {isTrackReference(item) ? <VideoTrack style={styles.video} trackRef={item} objectFit="contain" /> :
        <View style={[styles.video, styles.placeholder]}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{(item.participant.name||'Participant').trim().slice(0,1).toUpperCase()}</Text></View>
          <Text style={styles.placeholderName}>Camera off</Text>
        </View>}
      <Text numberOfLines={1} style={styles.tileCaption}>
        {item.participant.name || 'Participant'}
        {item.source === Track.Source.ScreenShare ? ' · screen' : ''}
      </Text>
    </View>
  )
  return <View style={styles.grow} onLayout={e=>setRoomWidth(e.nativeEvent.layout.width)}>
    <View style={styles.participantsHeader}><Text style={styles.peopleCount}>{participants.length.toLocaleString('en-US')} participants</Text>
      <Text style={styles.tilesCount}>{tracks.length} available video tracks</Text></View>
    <FlatList data={selected} renderItem={renderTile}
      keyExtractor={meetingTrackKey} removeClippedSubviews={false}
      numColumns={2} columnWrapperStyle={styles.tileRow}
      contentContainerStyle={styles.tiles} style={styles.grow}
      ListEmptyComponent={<Text style={styles.empty}>Waiting for video streams. Audio-only participants can still be heard.</Text>} />
    {pages > 1 && <View style={styles.pagination}>
      <Pressable accessibilityRole="button" disabled={current === 0}
        onPress={() => setPage((value) => Math.max(0, value - 1))} style={styles.pageButton}>
        <Text style={styles.pageText}>Previous</Text>
      </Pressable>
      <Text style={styles.pageText}>Page {current + 1} / {pages}</Text>
      <Pressable accessibilityRole="button" disabled={current >= pages - 1}
        onPress={() => setPage((value) => Math.min(pages - 1, value + 1))} style={styles.pageButton}>
        <Text style={styles.pageText}>Next</Text>
      </Pressable>
    </View>}
  </View>
}

function PersonalHostControls({meetingId,onLeave,waitingRoom}:{meetingId:string;onLeave:()=>void;waitingRoom?:boolean}){
 const {user}=useSession(),participants=useParticipants(),[expanded,setExpanded]=useState(false),[query,setQuery]=useState(''),[prompt,setPrompt]=useState<ActionPrompt|null>(null),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),lock=useRef(false),active=useRef(false),revision=useRef(0)
 useEffect(()=>{active.current=true;revision.current++;return()=>{active.current=false;revision.current++}},[user?.id,meetingId])
 const run=async(fn:(account:string,stillCurrent:()=>boolean)=>Promise<void>)=>{if(!user||lock.current||!active.current)return;const rev=revision.current,account=user.id,stillCurrent=()=>active.current&&rev===revision.current;lock.current=true;setBusy(true);setFailure('');try{await fn(account,stillCurrent)}catch(e){if(stillCurrent())setFailure(e instanceof Error?e.message:'Could not manage the meeting.')}finally{lock.current=false;if(stillCurrent()){setBusy(false);setPrompt(null)}}}
 const manage=(action:'end'|'remove',userId?:string)=>void run(async(account,current)=>{await api.personalMeetings.action(account,action,{id:meetingId,userId});if(action==='end'&&current())onLeave()})
 const share=()=>void run(async(account,current)=>{const d=await api.personalMeetings.detail(meetingId,account);if(!current())return;if(!d.access.canManage||d.meeting.id!==meetingId||d.meeting.status!=='LIVE')throw Error('Host access is no longer available.');let privateLink:unknown;if(d.meeting.visibility==='PRIVATE'){const r=await api.personalMeetings.action<{link:string}>(account,'invite',{id:meetingId});privateLink=r.link}if(!current())return;const path=inCallInvitePath({meetingId,visibility:d.meeting.visibility,status:d.meeting.status,canManage:d.access.canManage,privateLink});const url=path&&absoluteUrl(path);if(!url)throw Error('Secure meeting invitation unavailable.');await Share.share({message:url})})
 const guests=participants.filter(p=>p.identity!==user?.id),filtered=guests.filter(p=>(p.name||'Participant').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
 return <View style={styles.controls}><FeedbackDialog error={failure} blocked={!!prompt} onDismiss={()=>setFailure('')}/><Pressable accessibilityRole="button" accessibilityState={{expanded}} style={styles.pageButton} onPress={()=>{setExpanded(v=>!v);setQuery('')}}><Text style={styles.pageText}>{expanded?'Hide host controls':'Manage participants · '+guests.length}</Text></Pressable>{expanded?<ScrollView style={{maxHeight:180}} contentContainerStyle={{gap:6}} nestedScrollEnabled><View style={styles.buttonRow}><Pressable accessibilityRole="button" disabled={busy} style={[styles.pageButton,{flex:1}]} onPress={()=>setPrompt({title:'Invite someone to this meeting?',description:'Public meetings use a public link. Private meetings create one invitation for one account, valid for 24 hours. Guests still need waiting-room approval when enabled.',confirmLabel:'Share invitation',onConfirm:share})}><Text style={styles.pageText}>Invite people</Text></Pressable><Pressable accessibilityRole="button" style={[styles.pageButton,{flex:1}]} disabled={busy} onPress={()=>setPrompt({title:'End meeting for everyone?',description:'All participants will be disconnected.',confirmLabel:'End meeting',destructive:true,onConfirm:()=>manage('end')})}><Text style={styles.leaveText}>End for all</Text></Pressable></View>{guests.length>4?<TextInput accessibilityLabel="Find participant" placeholder="Find participant" placeholderTextColor="#b5d7ca" style={styles.hostSearch} value={query} onChangeText={setQuery}/>:null}{!filtered.length&&<Text style={styles.pageText}>{guests.length?'No matching participants.':'No other participants yet.'}</Text>}{filtered.map(item=><View key={item.identity} style={styles.participantsHeader}><Text style={[styles.pageText,{flex:1}]} numberOfLines={1}>{item.name||'Participant'}</Text><Pressable accessibilityRole="button" accessibilityLabel={'Remove '+(item.name||'participant')} style={styles.pageButton} disabled={busy} onPress={()=>setPrompt({title:'Remove participant?',description:'This member will lose admission to this meeting.',confirmLabel:'Remove',destructive:true,onConfirm:()=>manage('remove',item.identity)})}><Text style={styles.pageText}>Remove</Text></Pressable></View>)}</ScrollView>:null}{waitingRoom&&user?<WaitingGuests meetingId={meetingId} userId={user.id} compact/>:null}<ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/></View>
}

export default function NativeMeetingRoom({ navigation, route }: NativeMeetingScreenProps) {
  const { meetingId, serverUrl, token, microphone, camera,personal,voiceOnly,title,host,waitingRoom } = route.params
  const {user,status}=useSession()
  const [entryAccount]=useState(()=>user?.id)
  const sessionMatches=status==='authenticated'&&!!user&&entryAccount===user.id
  const [audioReady, setAudioReady] = useState(false)
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false),[disconnected,setDisconnected]=useState(false)
  const [leaving, setLeaving] = useState(false)
  const leaveLock=useRef(false)
  const leave = useCallback(() => {
    if (leaveLock.current) return
    leaveLock.current=true;setLeaving(true)
    if(navigation.canGoBack())navigation.goBack()
    else if(personal)navigation.replace('PersonalMeetings',{meetingId})
    else navigation.replace('Discover')
  }, [navigation,personal,meetingId])
  useEffect(()=>{
    if(!shouldStopMeetingStartup({connected,disconnected,sessionMatches,leaving}))return
    const timer=setTimeout(()=>{
      setError('The meeting could not connect in time. Return to the lobby, check your connection and join again.')
      setDisconnected(true)
    },MEETING_STARTUP_TIMEOUT_MS)
    return()=>clearTimeout(timer)
  },[connected,disconnected,sessionMatches,leaving])

  useEffect(() => {
    if(!sessionMatches||disconnected||leaving)return
    let active = true
    void AudioSession.startAudioSession().then(() => {
      if (active) setAudioReady(true)
      else void AudioSession.stopAudioSession()
    }).catch(() => {
      if (active){setError('Unable to start phone audio routing. Check audio permissions and try again.');setDisconnected(true)}
    })
    return () => {
      active = false
      void AudioSession.stopAudioSession()
    }
  }, [sessionMatches,disconnected,leaving])

  useEffect(()=>{if(!sessionMatches&&navigation.isFocused())leave()},[sessionMatches,navigation,leave])

  useEffect(() => {
    // Server side also revokes admission and removes participants from LiveKit.
    // Keep a local guard so a revoked user is not left on an inert call screen.
    if(!sessionMatches||disconnected||leaving)return
    let active = true,checking=false
    const verify = async () => {
      if(!active||checking||leaveLock.current)return
      checking=true
      try {
        const detail = personal?await api.personalMeetings.detail(meetingId,entryAccount):await api.meetings.detail(meetingId)
        if (!active) return
        if (detail.meeting.status !== 'LIVE' || !detail.access.canJoin) {
          setError('Your meeting access has ended.')
          leave()
        }
      } catch (reason) {
        if (!active) return
        if (reason instanceof ApiClientError && [401, 403, 404, 409, 503].includes(reason.status)) {
          setError('Meeting admission is no longer valid.')
          leave()
        }
      }finally{checking=false}
    }
    void verify()
    const interval = setInterval(() => { void verify() }, 15_000)
    return () => { active = false; clearInterval(interval) }
  }, [meetingId, leave,personal,sessionMatches,disconnected,leaving])

  if(!sessionMatches)return <SafeAreaView style={styles.screen}><View style={styles.loading}><Text style={styles.loadingText}>Meeting access ended because the signed-in account changed.</Text><Pressable accessibilityRole="button" style={styles.pageButton} onPress={leave}><Text style={styles.pageText}>Return to lobby</Text></Pressable></View></SafeAreaView>
  return <SafeAreaView style={styles.screen} edges={['top','bottom']}>
    <View style={styles.header}>
      <PremiumBackdrop mode="midnight"/>
      <View style={styles.headerMark}><Text style={styles.headerMarkText}>✦</Text></View>
      <View style={styles.grow}>
        <Text numberOfLines={1} style={styles.heading}>{title||'iEventPlux Meeting'}</Text>
        <Text style={styles.subheading}>{meetingConnectionLabel({audioReady,connected,disconnected})}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Leave meeting" onPress={leave} style={styles.headerLeave}>
        <Text style={styles.leaveText}>Leave</Text>
      </Pressable>
    </View>
    <FeedbackDialog error={error} onDismiss={()=>setError('')}/>
    {error ? <View style={styles.errorCard}>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable onPress={leave} accessibilityRole="button" style={styles.errorClose}>
        <Text style={styles.pageText}>Return to lobby</Text>
      </Pressable>
    </View> : null}
    {disconnected?<View style={styles.loading}><Text style={styles.loadingText}>Connection ended. Return to the meeting lobby to obtain fresh admission and reconnect.</Text><Pressable accessibilityRole="button" onPress={leave} style={styles.pageButton}><Text style={styles.pageText}>Return to lobby</Text></Pressable></View>:audioReady ? <LiveKitRoom
      token={token} serverUrl={serverUrl} connect={true}
      audio={microphone} video={voiceOnly?false:camera}
      options={{ adaptiveStream: true, dynacast: true }}
      onConnected={() => {setConnected(true);setError('')}}
      onDisconnected={()=>{setConnected(false);setDisconnected(true)}}
      onError={() => {setConnected(false);setDisconnected(true);setError('The media connection could not start. Return to the lobby and join again.')}}
      onMediaDeviceFailure={() => setError('A camera or microphone is unavailable. Check device permissions or turn it off and rejoin.')}
    >
      <ConnectionStatus/>
      <ParticipantTiles />
      {personal&&host?<PersonalHostControls key={user.id+':'+meetingId} meetingId={meetingId} onLeave={leave} waitingRoom={waitingRoom}/>:null}
      <RoomControls onLeave={leave} voiceOnly={voiceOnly} screenAllowed={personal&&!voiceOnly}/>
    </LiveKitRoom> :
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.loadingText}>Preparing native audio and media…</Text>
      </View>}
    {!connected?<Text style={styles.footer}>SECURE LIVEKIT CALL  ·  MICROPHONE & CAMERA CONTROLS  ·  {personal&&!voiceOnly&&(Platform.OS==='android'||(Platform.OS==='ios'&&IOS_REPLAYKIT_QA))?'SCREEN SHARING':'MEDIA PRIVACY CONTROLS'}</Text>:null}
  </SafeAreaView>
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#0b151b'},
  header:{padding:9,flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderColor:'#ffffff22',gap:10,backgroundColor:mobileDesign.forestDeep,overflow:'hidden'},
  headerMark:{width:41,height:41,backgroundColor:'#ffffff25',borderRadius:14,alignItems:'center',justifyContent:'center'},
  headerMarkText:{color:'#c7f8df',fontSize:22},grow:{flex:1},
  heading:{color:'#fff',fontSize:16,fontWeight:'900',letterSpacing:-.2},subheading:{color:'#c3e4d9',fontSize:11,marginTop:5,fontWeight:'700'},
  headerLeave:{backgroundColor:'#a63534',paddingHorizontal:15,minHeight:44,justifyContent:'center',borderRadius:14},
  leaveText:{color:'#fff',fontSize:12,fontWeight:'900'},
  participantsHeader:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:9,paddingHorizontal:9,paddingTop:6,paddingBottom:5},
  peopleCount:{color:'#fff',fontSize:14,fontWeight:'900'},tilesCount:{color:'#b5d7ca',fontSize:11,fontWeight:'700'},
  tiles:{paddingHorizontal:8,paddingBottom:16},tileRow:{gap:8,marginBottom:8},
  tile:{minWidth:0,borderRadius:14,backgroundColor:'#13242b',overflow:'hidden',borderColor:'#ffffff20',borderWidth:1},
  video:{width:'100%',aspectRatio:16/10,maxHeight:170},placeholder:{backgroundColor:'#1d3038',justifyContent:'center',alignItems:'center'},
  avatar:{width:36,height:36,borderRadius:18,backgroundColor:'#28504d',alignItems:'center',justifyContent:'center',marginBottom:4},avatarText:{color:'#fff',fontSize:16,fontWeight:'700'},
  placeholderName:{color:'#b7d9d1',fontSize:12,fontWeight:'700'},tileCaption:{color:'#fff',padding:5,fontWeight:'800',fontSize:11},
  empty:{color:'#c9e4dc',padding:24,textAlign:'center',fontSize:13,lineHeight:20},
  pagination:{flexDirection:'row',alignItems:'center',justifyContent:'space-around',padding:10,gap:8},
  pageButton:{borderRadius:10,borderWidth:1,borderColor:'#507a6d',padding:7,minHeight:44,justifyContent:'center'},
  hostSearch:{color:'#fff',borderColor:'#507a6d',borderWidth:1,borderRadius:12,minHeight:44,paddingHorizontal:12},
  pageText:{color:'#e1f7ea',fontSize:12,fontWeight:'800'},
  controls:{paddingHorizontal:8,paddingVertical:4,borderTopWidth:1,borderColor:'#30484e',backgroundColor:'#13242b',gap:8},
  buttonRow:{flexDirection:'row',flexWrap:'wrap',gap:6},
  controlButton:{flex:1,minWidth:64,minHeight:48,borderRadius:12,backgroundColor:'#e4f5ea',alignItems:'center',justifyContent:'center',gap:2,padding:6},
  controlText:{color:'#0e5b4d',fontSize:11,fontWeight:'900'},controlIcon:{color:'#0e5b4d',fontSize:21,fontWeight:'900'},
  controlOff:{backgroundColor:'#cad5d0'},leave:{backgroundColor:'#b53d3d'},leaveIcon:{color:'#fff',fontSize:22,fontWeight:'900'},
  errorCard:{padding:14,backgroundColor:'#562926',gap:10},error:{color:'#ffe1dd',fontSize:12,lineHeight:20},
  errorClose:{borderRadius:13,borderColor:'#e9a29e',borderWidth:1,padding:12,alignSelf:'flex-start'},
  loading:{flex:1,justifyContent:'center',alignItems:'center',gap:15},loadingText:{color:'#d1f5e9',fontSize:13,fontWeight:'700'},
  footer:{paddingHorizontal:8,paddingVertical:3,textAlign:'center',color:'#9bc6b8',fontSize:9,lineHeight:15,fontWeight:'800',letterSpacing:.2},
})
