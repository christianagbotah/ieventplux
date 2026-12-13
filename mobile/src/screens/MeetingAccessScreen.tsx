import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/**
 * Native mobile meeting access: explicitly checks OS permissions using Expo's
 * native APIs and opens the secure web meeting in the system browser.
 *
 * This is NOT yet a native LiveKit video client; that requires a compatible
 * react-native-webrtc + LiveKit custom development build, not Expo Go.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {useIsFocused} from '@react-navigation/native'
import {FeedbackDialog} from '../components/FeedbackDialog'
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import {
  ActivityIndicator, AppState, Linking, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from 'react-native'
import { api, ApiClientError, absoluteUrl } from '../api/client'
import type { MeetingAccessScreenProps } from '../navigation'
import { theme } from '../theme'
import {PremiumBackdrop,TileGlyph,LabelPill,mobileDesign} from '../ui/PremiumUI'
import { nativePermissionStatus, secureMeetingUrl, ensureDevicePermission,cameraPreviewAllowed } from '../lib/meeting-device-access'
import { mayEnterNativeRoom, validNativeMeetingCredentials } from '../lib/native-meeting-policy'

type MeetingData = Awaited<ReturnType<typeof api.meetings.forEvent>>
type LoadState = { status: 'loading' } | { status: 'error'; reason: string } | { status: 'ready'; data: MeetingData }

export default function MeetingAccessScreen({ route, navigation }: MeetingAccessScreenProps) {
 const styles=useAdaptiveStyles(baseStyles)

  const { eventId } = route.params
  const [camera, askCamera, readCamera] = useCameraPermissions()
  const [microphone, askMicrophone, readMicrophone] = useMicrophonePermissions()
  const [room, setRoom] = useState<LoadState>({ status: 'loading' })
  const [busy, setBusy] = useState<'camera' | 'microphone' | 'opening' | 'joining' | null>(null)
  const [joinMic, setJoinMic] = useState(true)
  const [joinCamera, setJoinCamera] = useState(true)
  const [preview, setPreview] = useState(false)
  const [previewReady,setPreviewReady]=useState(false)
  const [facing,setFacing]=useState<'front'|'back'>('front')
  const [notice, setNotice] = useState('')
  const [failure,setFailure]=useState('')
  const [foreground,setForeground]=useState(AppState.currentState==='active')
  const focused=useIsFocused(),focusRef=useRef(focused),lock=useRef(false)
  focusRef.current=focused
  const previewActive=cameraPreviewAllowed(focused,foreground,preview,!!camera?.granted)
  useEffect(()=>{if(!previewActive){setPreviewReady(false);return}if(previewReady)return;const timeout=setTimeout(()=>{setPreview(false);setFailure('Camera did not finish starting. Try the other camera or close apps using it.')},12000);return()=>clearTimeout(timeout)},[previewActive,previewReady,facing])
  const refreshPermissions=useCallback(()=>{void Promise.allSettled([readCamera(),readMicrophone()])},[readCamera,readMicrophone])
  useEffect(()=>{if(!focused){setPreview(false);return}setForeground(AppState.currentState==='active');refreshPermissions();const sub=AppState.addEventListener('change',state=>{setForeground(state==='active');if(state==='active')refreshPermissions();else setPreview(false)});return()=>sub.remove()},[focused,refreshPermissions])

  const load = useCallback(async () => {
    setRoom({ status: 'loading' })
    try {
      const data = await api.meetings.forEvent(eventId)
      setRoom({ status: 'ready', data })
    } catch (error) {
      setRoom({
        status: 'error',
        reason: error instanceof ApiClientError ? error.message : 'Unable to load the meeting for this event.',
      })
    }
  }, [eventId])

  useEffect(() => { void load() }, [load])
  useEffect(() => { if (!camera?.granted) setPreview(false) }, [camera?.granted])

  const ask = async (kind: 'camera' | 'microphone') => {
    if (lock.current||!focusRef.current) return
    lock.current=true;setBusy(kind)
    setNotice('');setFailure('')
    try {
      const result = kind === 'camera' ? await ensureDevicePermission(readCamera,askCamera) : await ensureDevicePermission(readMicrophone,askMicrophone)
      if(!focusRef.current)return
      if (result.granted) {
        if(kind==='camera'){setPreviewReady(false);setPreview(true);return}
        setNotice('Microphone permission granted. No audio is recorded by this diagnostic.')
      } else {
        setFailure(kind === 'camera'
          ? 'Camera permission is still denied. Check the phone settings for iEventPlux.'
          : 'Microphone permission is still denied. Check the phone settings for iEventPlux.')
      }
    } catch {
      setFailure('This device could not complete the permission request. Review the app permissions in system settings.')
    } finally { lock.current=false;setBusy(null) }
  }

  const openSettings = async () => {
    try { await Linking.openSettings() }
    catch {
      setFailure('Open your phone settings, find iEventPlux, and allow camera and microphone access.')
    }
  }

  const joinNativeMeeting = async () => {
    if (room.status !== 'ready' || !room.data.meeting || lock.current||!focusRef.current) return
    const meeting = room.data.meeting
    if (!mayEnterNativeRoom({
      meetingStatus: meeting.status,
      engine: meeting.mediaEngine,
      nativeCapable: Constants.executionEnvironment !== ExecutionEnvironment.StoreClient,
    })) {
      setNotice('Native video calling needs a custom iEventPlux build and an active LiveKit meeting.')
      return
    }
    lock.current=true;setBusy('joining')
    setNotice('');setFailure('');setPreview(false)
    try {
      // Native OS permission prompts are directly tied to this Join button.
      // Both devices can be disabled to join as a listener without prompts.
      if (joinMic) {
        const granted = await ensureDevicePermission(readMicrophone,askMicrophone)
        if (!granted.granted) throw new Error('Microphone access is required for joining with microphone on. Switch it off to listen only, or allow access in phone settings.')
      }
      if (joinCamera) {
        const granted = await ensureDevicePermission(readCamera,askCamera)
        if (!granted.granted) throw new Error('Camera access is required for joining with camera on. Switch it off to join without video, or allow access in phone settings.')
      }
      setPreview(false)
      // The same server-side ticket, RSVP and removal gates protect web and native.
      const credentials = await api.meetings.joinCredentials(meeting.id)
      if (!validNativeMeetingCredentials(credentials)) {
        throw new Error('The media server returned invalid secure meeting credentials.')
      }
      if(!focusRef.current)return
      navigation.navigate('NativeMeeting', {
        meetingId: meeting.id, serverUrl: credentials.serverUrl, token: credentials.token,
        microphone: joinMic, camera: joinCamera,
      })
    } catch (error) {
      setFailure(error instanceof ApiClientError ? error.message :
        error instanceof Error ? error.message : 'Unable to join the live meeting.')
    } finally {
      lock.current=false;setBusy(null)
    }
  }

  const openWebMeeting = async () => {
    if (room.status !== 'ready' || !room.data.meeting || lock.current||!focusRef.current) return
    const meeting = room.data.meeting
    if (meeting.status !== 'LIVE') {
      setNotice('The organizer has not started this meeting. Please check again later.')
      return
    }
    const url = secureMeetingUrl(absoluteUrl('/'), meeting.id)
    if (!url) {
      setNotice('A secure HTTPS meeting address is not configured. Please contact the event organizer.')
      return
    }
    setPreview(false) // Release the local camera before a separate browser requests it.
    lock.current=true;setBusy('opening');setFailure('');setNotice('')
    try {
      await Linking.openURL(url)
      setNotice('Opened the meeting in your system browser. You may need to sign in again there, then allow camera and microphone access.')
    } catch {
      setFailure('Could not open the secure meeting link. Use Chrome or Safari to visit the iEventPlux event page.')
    } finally { lock.current=false;setBusy(null) }
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <View style={styles.heading}>
      <PremiumBackdrop mode="midnight"/>
      <View style={styles.heroTop}><Text style={styles.eyebrow}>✦  iEVENTPLUX MEETINGS</Text><Text style={styles.heroSymbol}>◎</Text></View>
      <Text style={styles.title}>Your room. Your people. Your moment.</Text>
      <Text style={styles.description}>Join a secure event meeting directly in the app. Choose your camera and microphone preferences before entering.</Text>
      <View style={styles.heroFoot}><Text style={styles.heroFootText}>NATIVE LIVEKIT VIDEO</Text><Text style={styles.heroFootText}>SECURE EVENT ACCESS</Text></View>
    </View>
    <FeedbackDialog onDismiss={()=>{setFailure('');setNotice('')}} error={failure} notice={notice} kind="info" blocked={busy!==null}/>

    <View style={styles.card}>
      <View style={styles.cardHead}><TileGlyph kind="scanner" size={46}/><View style={styles.cardHeadText}><Text style={styles.cardTitle}>Check your devices</Text><Text style={styles.cardDescription}>OS permissions are requested only when you choose to enable them.</Text></View></View>
      <View style={styles.permissionRow}>
        <View style={styles.permissionInfo}>
          <Text style={styles.permissionTitle}>Camera  ▣</Text>
          <Text style={styles.permissionStatus}>{nativePermissionStatus(camera?.granted, camera?.canAskAgain)}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Request native camera permission"
          style={styles.secondaryButton} disabled={busy !== null} onPress={() => void ask('camera')}>
          {busy === 'camera' ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={styles.secondaryText}>{camera?.granted ? 'Test camera' : 'Allow camera'}</Text>}
        </Pressable>
      </View>
      {camera?.granted && <Pressable
        accessibilityRole="button" accessibilityLabel={preview ? 'Stop local camera preview' : 'Start local camera preview'}
        style={[styles.secondaryButton, styles.previewToggle]} onPress={() => {setFailure('');setNotice('');setPreviewReady(false);setPreview((current) => !current)}}>
        <Text style={styles.secondaryText}>{preview ? 'Stop camera preview' : 'Preview my camera'}</Text>
      </Pressable>}
      {camera?.granted && !preview && <Pressable accessibilityRole="button" style={[styles.secondaryButton,styles.previewToggle]} onPress={()=>setFacing(v=>v==='front'?'back':'front')}><Text style={styles.secondaryText}>{facing==='front'?'Use rear camera':'Use front camera'}</Text></Pressable>}
      {previewActive && <View style={styles.previewWrap}>
        <CameraView key={facing} style={styles.cameraView} facing={facing} mode="picture" onCameraReady={()=>setPreviewReady(true)} onMountError={()=>{setPreviewReady(false);setPreview(false);setFailure('Camera could not start. Try the other camera, close other apps using the camera, or check system permissions.')}} />
        <View pointerEvents="box-none" style={styles.previewTop}><View style={styles.previewStatus}><Text style={styles.previewStatusText}>LOCAL CAMERA</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close local camera preview" onPress={()=>{setPreview(false);setPreviewReady(false)}} style={styles.previewClose}><Text style={styles.previewCloseText}>×</Text></Pressable></View>
        <View style={styles.previewBottom}><Text style={styles.previewNote}>{previewReady?'Local preview ready · no recording or upload':'Starting local camera…'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Switch camera" disabled={!previewReady} onPress={()=>{setPreviewReady(false);setFacing(v=>v==='front'?'back':'front')}} style={styles.previewSwitch}><Text style={styles.previewCloseText}>↻</Text></Pressable></View>
      </View>}
      <View style={styles.permissionRow}>
        <View style={styles.permissionInfo}>
          <Text style={styles.permissionTitle}>Microphone  ◉</Text>
          <Text style={styles.permissionStatus}>{nativePermissionStatus(microphone?.granted, microphone?.canAskAgain)}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Request native microphone permission"
          style={styles.secondaryButton} disabled={busy !== null} onPress={() => void ask('microphone')}>
          {busy === 'microphone' ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={styles.secondaryText}>{microphone?.granted ? 'Recheck' : 'Allow microphone'}</Text>}
        </Pressable>
      </View>
      {(camera?.canAskAgain === false || microphone?.canAskAgain === false) && <Pressable
        onPress={() => void openSettings()} accessibilityRole="button" style={styles.settingsButton}>
        <Text style={styles.settingsText}>Open app permissions in system settings</Text>
      </Pressable>}

    </View>

    <View style={styles.card}>
      <View style={styles.cardHead}><TileGlyph kind="event" size={46}/><View style={styles.cardHeadText}><Text style={styles.cardTitle}>Enter your group meeting</Text><Text style={styles.cardDescription}>Meet attendees and organizers securely.</Text></View></View>
      {room.status === 'loading' ? <ActivityIndicator style={styles.indicator} color={theme.colors.primary} /> :
        room.status === 'error' ? <>
          <Text style={styles.cardDescription}>{room.reason}</Text>
          <Pressable style={styles.secondaryButton} onPress={() => void load()} accessibilityRole="button"><Text style={styles.secondaryText}>Retry meeting status</Text></Pressable>
        </> : !room.data.enabled ? <Text style={styles.cardDescription}>Meetings are currently unavailable for this event.</Text>
        : !room.data.meeting ? <Text style={styles.cardDescription}>The organizer has not created a group meeting for this event yet.</Text>
        : <>
          <Text style={styles.meetingTitle}>{room.data.meeting.title}</Text>
          <LabelPill label={room.data.meeting.status==='LIVE'?'● LIVE NOW':room.data.meeting.status.replace(/_/g,' ')} tone={room.data.meeting.status==='LIVE'?'mint':'cream'}/>
          {room.data.meeting.mediaEngine === 'sfu' &&
            Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && <>
            <View style={styles.nativeOptions}>
              <Text style={styles.meetingTitle}>Choose how you join</Text>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: joinMic }}
                style={styles.optionRow} disabled={busy!==null} onPress={() => setJoinMic((value) => !value)}>
                <Text style={styles.optionText}>{joinMic ? '☑' : '☐'}  Join with microphone</Text>
              </Pressable>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: joinCamera }}
                style={styles.optionRow} disabled={busy!==null} onPress={() => setJoinCamera((value) => !value)}>
                <Text style={styles.optionText}>{joinCamera ? '☑' : '☐'}  Join with camera</Text>
              </Pressable>
              <Text style={styles.cardDescription}>Keep both off for listen-only. All attendees join the same LiveKit event room without an artificial attendee limit.</Text>
            </View>
            <Pressable style={[styles.primaryButton, (room.data.meeting.status !== 'LIVE' || busy !== null) && styles.disabled]}
              disabled={room.data.meeting.status !== 'LIVE' || busy !== null}
              accessibilityRole="button" accessibilityLabel="Join group video meeting in iEventPlux"
              onPress={() => void joinNativeMeeting()}>
              {busy === 'joining' ? <ActivityIndicator color="#ffffff" /> :
                <Text style={styles.primaryText}>Join meeting in iEventPlux  →</Text>}
            </Pressable>
          </>}
          <Pressable style={[styles.secondaryButton, (room.data.meeting.status !== 'LIVE' || busy !== null) && styles.disabled]}
            disabled={room.data.meeting.status !== 'LIVE' || busy !== null}
            accessibilityRole="button" accessibilityLabel="Open live meeting in system browser"
            onPress={() => void openWebMeeting()}>
            {busy === 'opening' ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={styles.secondaryText}>Use browser fallback instead</Text>}
          </Pressable>
        </>}
      <Text style={styles.handoff}>
        Native LiveKit group calls require an installed iEventPlux development/release
        build; they do not run in Expo Go. Browser meeting is retained as a
        fallback and may require browser sign-in separately.
        {' '}Phone screen sharing is not yet implemented in the native room.
      </Text>
    </View>
    <Text style={styles.footer}>Platform: {Platform.OS}. Screen sharing and microphone capture during calls depend on the browser and operating system.</Text>
  </ScrollView>
}

const baseStyles=StyleSheet.create({
  screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:10,paddingBottom:24,gap:8},
  heading:{backgroundColor:mobileDesign.forestDeep,borderRadius:14,padding:12,overflow:'hidden',shadowColor:mobileDesign.forestDeep,shadowOpacity:.2,shadowRadius:18,shadowOffset:{width:0,height:10},elevation:5},
  heroTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},heroSymbol:{fontSize:25,color:mobileDesign.gold},
  eyebrow:{color:'#c7f6e6',fontSize:10,fontWeight:'900',letterSpacing:1.2},
  title:{color:'#fff',fontSize:22,lineHeight:28,fontWeight:'800',letterSpacing:-.5,marginTop:6},
  description:{color:'#def2eb',fontSize:13,lineHeight:18,marginTop:5},
  heroFoot:{marginTop:8,paddingTop:6,borderTopWidth:1,borderTopColor:'#ffffff40',flexDirection:'row',flexWrap:'wrap',gap:12},
  heroFootText:{fontSize:9,fontWeight:'900',color:'#d4f4e6',letterSpacing:.65},
  card:{backgroundColor:'#fff',borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,padding:10,gap:8,
    shadowColor:mobileDesign.shadow,shadowOpacity:.05,shadowRadius:12,shadowOffset:{width:0,height:7},elevation:2},
  cardHead:{flexDirection:'row',alignItems:'center',gap:12},cardHeadText:{flex:1,minWidth:0,gap:4},
  cardTitle:{color:mobileDesign.ink,fontSize:17,fontWeight:'900'},
  cardDescription:{color:mobileDesign.inkMuted,fontSize:12,lineHeight:19},
  permissionRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderTopWidth:1,borderColor:mobileDesign.border,paddingTop:8,gap:8},
  permissionInfo:{flex:1,minWidth:0},permissionTitle:{color:mobileDesign.ink,fontSize:14,fontWeight:'900'},
  permissionStatus:{color:mobileDesign.inkMuted,fontSize:11,marginTop:5,lineHeight:17},
  secondaryButton:{borderColor:'#c2e6d6',backgroundColor:mobileDesign.mintSoft,borderWidth:1,borderRadius:9,minHeight:44,minWidth:88,alignItems:'center',justifyContent:'center',paddingHorizontal:13},
  secondaryText:{color:mobileDesign.emerald,fontWeight:'900',fontSize:12,textAlign:'center'},
  previewToggle:{alignSelf:'flex-start'},previewWrap:{overflow:'hidden',borderRadius:12,backgroundColor:mobileDesign.forestDeep},
  cameraView:{width:'100%',aspectRatio:3/4,maxHeight:420},previewTop:{position:'absolute',top:10,left:10,right:10,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},previewStatus:{backgroundColor:'#081822dc',borderRadius:12,padding:8},previewStatusText:{color:'#fff',fontSize:11,fontWeight:'800'},previewClose:{width:44,height:44,borderRadius:22,backgroundColor:'#b93744',alignItems:'center',justifyContent:'center'},previewCloseText:{color:'#fff',fontSize:23,fontWeight:'700'},previewBottom:{position:'absolute',bottom:0,left:0,right:0,flexDirection:'row',alignItems:'center',padding:10,gap:6,backgroundColor:'#081822dc'},previewNote:{flex:1,color:'#fff',fontSize:12,lineHeight:17,textAlign:'center'},previewSwitch:{width:44,height:44,borderRadius:22,backgroundColor:'#324950',alignItems:'center',justifyContent:'center'},
  settingsButton:{padding:14,borderRadius:15,backgroundColor:'#fff4e9'},settingsText:{color:'#8b5318',fontSize:12,fontWeight:'900'},
  notice:{fontSize:12,lineHeight:20,padding:14,borderRadius:16,color:mobileDesign.forest,backgroundColor:mobileDesign.mintSoft},
  meetingTitle:{color:mobileDesign.ink,fontSize:15,fontWeight:'900',lineHeight:22},
  primaryButton:{backgroundColor:mobileDesign.emerald,minHeight:44,borderRadius:10,alignItems:'center',justifyContent:'center',paddingHorizontal:14},
  primaryText:{color:'#fff',fontSize:13,fontWeight:'900',textAlign:'center'},
  nativeOptions:{marginTop:8,borderTopWidth:1,borderColor:mobileDesign.border,paddingTop:8,gap:6},
  optionRow:{minHeight:44,justifyContent:'center',backgroundColor:'#f6f9f8',borderRadius:14,paddingHorizontal:13,borderWidth:1,borderColor:mobileDesign.border},
  optionText:{fontSize:13,fontWeight:'800',color:mobileDesign.ink},disabled:{opacity:.47},
  handoff:{paddingTop:13,borderTopWidth:1,borderColor:mobileDesign.border,color:mobileDesign.inkMuted,fontSize:11,lineHeight:18},
  indicator:{marginVertical:15},footer:{color:mobileDesign.inkMuted,fontSize:11,lineHeight:18,textAlign:'center'},
})
