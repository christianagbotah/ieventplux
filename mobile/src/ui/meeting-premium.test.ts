import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const screen=(name:string)=>readFileSync(new URL(`../screens/${name}.tsx`,import.meta.url),'utf8')

test('native meeting entry uses branded React Native screens and system OS permission hooks',()=>{
  const code=screen('MeetingAccessScreen')
  expect(code).toContain('PremiumBackdrop')
  expect(code).toContain('mobileDesign')
  expect(code).toContain('useCameraPermissions()')
  expect(code).toContain('useMicrophonePermissions()')
  expect(code).toContain('api.meetings.joinCredentials(meeting.id)')
  expect(code).toContain("navigation.navigate('NativeMeeting'")
  expect(code).not.toContain('Alert.alert')
  expect(code).not.toContain('<WebView')
})
test('in-call camera and mic toggles ask native OS permissions when enabled from listener state',()=>{
  const code=screen('NativeMeetingRoom')
  expect(code).toContain('const [,requestCamera,readCamera] = useCameraPermissions()')
  expect(code).toContain('const [,requestMicrophone,readMicrophone] = useMicrophonePermissions()')
  expect(code).toContain('await ensureDevicePermission(readCamera,requestCamera)')
  expect(code).toContain('await ensureDevicePermission(readMicrophone,requestMicrophone)')
  expect(code).toContain('await room.localParticipant.setCameraEnabled(turnOn)')
  expect(code).toContain('await room.localParticipant.setMicrophoneEnabled(turnOn)')
  expect(code).toContain('api.meetings.detail(meetingId)')
})
test('native meeting keeps paginated tiles without restricting the server participant count',()=>{
  const code=screen('NativeMeetingRoom')
  expect(code).toContain('const VISIBLE_TILES = 8')
  expect(code).toContain('orderedMeetingTracks(tracks).slice(current * VISIBLE_TILES')
  expect(code).toContain('participants.length.toLocaleString')
  expect(code).not.toContain('participants.slice(0,8)')
  expect(code).toContain('onDisconnected={()=>{setConnected(false);setDisconnected(true)}}')
  expect(code).toContain('Return to lobby')
})

test('Android screen capture requires an explicit confirmation and stops on request; connection state is visible',()=>{const code=screen('NativeMeetingRoom');expect(code).toContain("Platform.OS==='android'");expect(code).toContain('Share your screen?');expect(code).toContain('setScreenShareEnabled(turnOn,{audio:false})');expect(code).toContain('Stop screen sharing');expect(code).toContain('RoomEvent.ConnectionStateChanged');expect(code).toContain('RoomEvent.ConnectionQualityChanged');expect(code).toContain('fresh admission')})

test('camera diagnostic reports readiness only after the native callback',()=>{const source=readFileSync(new URL('../screens/MeetingAccessScreen.tsx',import.meta.url),'utf8');expect(source).toContain('onCameraReady');expect(source).toContain('previewReady?');expect(source).toContain('Use rear camera');expect(source).toContain('Camera did not finish starting')})

test('iOS screen publishing is opt-in and invokes native picker only after explicit user confirmation',()=>{const code=screen('NativeMeetingRoom');expect(code).toContain("EXPO_PUBLIC_IEVENTPLUX_IOS_REPLAYKIT_QA==='yes'");expect(code).toContain('LKRNScreenCapturePickerViewManager');expect(code).toContain('await picker.show(tag)');expect(code).toContain('ScreenCapturePickerView ref={screenCaptureRef}');expect(code).toContain('if(!screenAllowed||voiceOnly||!screenSupported)');expect(code).toContain('setScreenShareEnabled(turnOn,{audio:false})')})

test('in-call host share is explicitly confirmed, server checked, and scoped to the current account',()=>{const code=screen('NativeMeetingRoom');expect(code).toContain('Invite people');expect(code).toContain('api.personalMeetings.detail(meetingId,account)');expect(code).toContain('api.personalMeetings.detail(meetingId,entryAccount)');expect(code).toContain('inCallInvitePath(');expect(code).toContain('await Share.share({message:url})');expect(code).toContain('entryAccount===user.id');expect(code).toContain('if(!sessionMatches)return');expect(code).toContain('accessibilityLabel="Find participant"')})

test('room return is account-scoped and uses fresh server admission rather than persisting media credentials',()=>{const code=screen('PersonalMeetingsScreen');expect(code).toContain("key={user.id+':'+(meetingId??'')}");expect(code).toContain('meetingLinkId(route.params?.meetingId)');expect(code).toContain('returnRoom=useRef(initialMeetingId)');expect(code).toContain('api.personalMeetings.detail(id,userId)');expect(code).toContain('api.personalMeetings.detail(lobbyId,userId)');expect(code).toContain('revision===focusRevision.current');expect(code).toContain('setCamera(false)')})

test('native video list retains mounted surfaces and uses stable source keys',()=>{const code=screen('NativeMeetingRoom');expect(code).toContain('keyExtractor={meetingTrackKey} removeClippedSubviews={false}');expect(code).toContain('onlySubscribed:false');expect(code).toContain('maxHeight:170');expect(code).toContain('compact/>')})

test('native room keeps equal-width video tiles and compact accessible admission and device controls',()=>{
 const room=screen('NativeMeetingRoom')
 for(const v of ['meetingTileWidth(roomWidth||width)','onLayout={e=>setRoomWidth','width:tileWidth','<ControlGlyph kind="microphone"','<ControlGlyph kind="camera"','minHeight:48','!connected?<Text style={styles.footer}'])expect(room).toContain(v)
 const waiting=readFileSync(new URL('../components/WaitingGuests.tsx',import.meta.url),'utf8')
 for(const v of ["'approve-admission':'deny-admission'",'minHeight:44,minWidth:52',"flexWrap:'wrap'",'accessibilityLabel={(approve?'])expect(waiting).toContain(v)
})
