import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/**
 * Check-in scanner — expo-camera barcode scanning + POST /api/v1/checkin/scan.
 *
 * What works where (see docs/NATIVE_MODULES.md for the full matrix):
 *  - expo-camera BARCODE SCANNING DOES work in Expo Go — this screen is usable
 *    there for online scanning (staff cookie session permitting).
 *  - RTMP/broadcast live publishing does NOT work in Expo Go and is not
 *    implemented here at all (development build + custom native module needed).
 *
 * Scan semantics (mirrors src/server/services/checkin.ts on the web app):
 *  - `payload` is the QR string "IEVX1.<ticketId>.<hmac>" or a plain ticket code.
 *  - `clientScanId` is an idempotency key: the server stores every scan by it
 *    and replays the ORIGINAL result if the same id is submitted twice (e.g. a
 *    retry after a flaky network). We therefore use
 *    `<device-uuid>:<timestamp>:<rand>` — the device-uuid part is persisted in
 *    AsyncStorage so scans are traceable per device, while the suffix keeps
 *    each submission unique.
 *  - Result banner: ADMITTED=green, DUPLICATE=amber, INVALID=red,
 *    CONFLICT=red (offline replay collided with an earlier admission).
 *
 * Offline loop — COMPLETE since round 30 (was a labelled stub):
 *  1. ONLINE scans hit /checkin/scan directly. NETWORK failures append to the
 *     account-scoped device-protected FIFO queue (500; new scans refused
 *     at the cap, existing scans preserved) with local dedup (same payload + event
 *     is not queued twice).
 *  2. Offline verification is ADVISORY: against the pre-downloaded roster
 *     (GET /checkin/roster-proof — salted credential fingerprints and eligibility only)
 *     each queued scan gets a local verdict (roster match / not valid /
 *     not on roster / no roster). The server still decides at sync time.
 *  3. Sync triggers: NetInfo connectivity regain, AppState active, and the
 *     manual Sync now button. Failed batches stay queued verbatim (the
 *     triggers are discrete, so there is no busy retry loop to back off).
 *  4. Post-sync REVIEW: CONFLICT/DUPLICATE/INVALID outcomes from the last
 *     flush are surfaced in a review panel (the door lead acknowledges
 *     them) — the server preserves conflicts as results instead of
 *     discarding them, so nothing is lost, and nothing is hidden.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {useFocusEffect,useIsFocused} from '@react-navigation/native'
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import NetInfo from '@react-native-community/netinfo'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ApiClientError, api, formatDateTime, type ScanResult } from '../api/client'
import {
  downloadRoster,
  enableColdRestartCapture,
  acknowledgeSyncReview,
  clearExpiredNativeScans,
  legacyCheckinPendingExists,
  enqueueOfflineScan,
  pendingVerdicts,
  readQueue,
  readRoster,
  readSyncReport,
  syncOfflineQueue,
  verifyOffline,
  validCaptureAuthorization,
  readScannerRegistration,
  invalidateRoster,
  type OfflineVerdict,
  type PendingVerdictRow,
  type RosterCache,
  type SyncReport,
} from '../lib/checkin-offline'
import {disarmColdCapture} from '../lib/cold-checkin-grant'
import { theme } from '../theme'
import {PremiumBackdrop,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import type { CheckinScreenProps } from '../navigation'

const DEVICE_SCAN_ID_KEY = 'ieventplux.device.scanId'

/** Small random-hex helper (no uuid dependency needed for a scan id). */
function randomHex(len: number): string {
  let s = ''
  for (let i = 0; i < len; i += 1) s += Math.floor(Math.random() * 16).toString(16)
  return s
}

/** RFC-4122-shaped, Math.random-based device id — uniqueness, not crypto, is the goal. */
function makeDeviceScanId(): string {
  return `${randomHex(8)}-${randomHex(4)}-4${randomHex(3)}-${randomHex(4)}-${randomHex(12)}`
}

type Banner =
  | { kind: 'result'; scan: ScanResult }
  | { kind: 'queued'; payload: string; pending: number; droppedAtCap: number; verdict: OfflineVerdict }
  | { kind: 'duplicate'; payload: string; pending: number }
  | { kind: 'synced'; report: SyncReport }
  | { kind: 'roster'; count: number; savedAt: string }
  | { kind: 'error'; message: string }

const RESULT_COLORS: Record<ScanResult['result'], string> = {
  ADMITTED: theme.colors.success,
  DUPLICATE: theme.colors.warning,
  INVALID: theme.colors.danger,
  CONFLICT: theme.colors.danger,
}

const VERDICT_COLORS: Record<OfflineVerdict['verdict'], string> = {
  ROSTER_MATCH: theme.colors.warning,
  ROSTER_NOT_VALID: theme.colors.danger,
  NOT_ON_ROSTER: theme.colors.danger,
  NO_ROSTER: theme.colors.warning,
}

export default function CheckinScreen(props:CheckinScreenProps){
 const {status,user}=useSession()
 if(status!=='authenticated'||!user)return <CheckinSignIn navigation={props.navigation}/>
 return <AccountCheckin key={user.id+':'+(props.route.params?.eventId??'choose')} {...props} owner={user.id}/>
}
function CheckinSignIn({navigation}:{navigation:CheckinScreenProps['navigation']}){
 const styles=useAdaptiveStyles(baseStyles)
 return <SafeAreaView style={styles.safe}><View style={styles.setupCard}><Text style={styles.setupSectionTitle}>Sign in to check in attendees</Text><Pressable style={styles.button} accessibilityRole="button" onPress={()=>navigation.navigate('Login')}><Text style={styles.buttonText}>Sign in</Text></Pressable></View></SafeAreaView>
}
function AccountCheckin({route,owner}:CheckinScreenProps&{owner:string}){
 const styles=useAdaptiveStyles(baseStyles)

  const routeEventId = route.params?.eventId
  const [eventId, setEventId] = useState<string | null>(routeEventId ?? null)
  const [manualCode, setManualCode] = useState('')
  const [banner, setBanner] = useState<Banner | null>(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [expiredIds,setExpiredIds]=useState<string[]>([])
  const [reviewedExpiredIds,setReviewedExpiredIds]=useState<string[]|null>(null)
  const [deviceScanId, setDeviceScanId] = useState<string | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [roster, setRoster] = useState<RosterCache | null>(null)
  const [rosterBusy, setRosterBusy] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [report, setReport] = useState<SyncReport | null>(null)
  const [verdicts, setVerdicts] = useState<PendingVerdictRow[]>([])
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewBusy,setReviewBusy]=useState(false),reviewLock=useRef(false)
  const [offlineConsent,setOfflineConsent]=useState(false)
  const [coldPreparing,setColdPreparing]=useState(false),[coldNotice,setColdNotice]=useState('')
  const coldConsentRef=useRef(false)
  const selectedEventRef=useRef(eventId);selectedEventRef.current=eventId
  const [legacyPending,setLegacyPending]=useState(false)
  const syncLock=useRef(false),scanLockRef=useRef(false),captureActive=useRef(false)
  const focused=useIsFocused(),[appActive,setAppActive]=useState(AppState.currentState==='active'),[scanning,setScanning]=useState(false)
  useFocusEffect(useCallback(()=>{captureActive.current=true;return()=>{captureActive.current=false}},[]))
  useEffect(()=>{const sub=AppState.addEventListener('change',state=>setAppActive(state==='active'));return()=>sub.remove()},[])

  // Stable per-device id (persisted) — see header for why each scan adds a suffix.
  useEffect(() => {
    let cancelled = false
    AsyncStorage.getItem(DEVICE_SCAN_ID_KEY)
      .then((stored) => {
        if (cancelled) return
        const id = stored ?? makeDeviceScanId()
        setDeviceScanId(id)
        if (!stored) void AsyncStorage.setItem(DEVICE_SCAN_ID_KEY, id)
      })
      .catch(() => {
        if (!cancelled) setDeviceScanId(makeDeviceScanId())
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Last sync report (persisted) + queue length on mount.
  useEffect(() => {
    void readSyncReport(owner).then(setReport)
    void legacyCheckinPendingExists().then(setLegacyPending)
    void readQueue(owner).then(q=>{setPendingCount(q.filter(s=>!s.expired).length);setExpiredIds(q.filter(s=>s.expired).map(s=>s.clientScanId))}).catch(()=>setBanner({kind:"error",message:"Pending storage unavailable. Existing scans have not been removed."}))
  }, [owner])

  // Roster cache for the selected event (advisory offline verification).
  useEffect(() => {
    if (!eventId) {
      setRoster(null)
      return
    }
    let cancelled = false
    void readRoster(owner,eventId).then((r) => {
      if (!cancelled) setRoster(r)
    })
    return () => {
      cancelled = true
    }
  }, [owner,eventId])

  const refreshPending = useCallback(async () => {
    const queue = await readQueue(owner)
    setPendingCount(queue.filter(s=>!s.expired).length)
    setExpiredIds(queue.filter(s=>s.expired).map(s=>s.clientScanId))
    if (eventId) setVerdicts(await pendingVerdicts(owner,roster,eventId))
  }, [owner,eventId,roster])

  useEffect(() => {
    void refreshPending().catch(()=>setBanner({kind:"error",message:"Pending storage unavailable."}))
  }, [refreshPending])

  const handleSync = useCallback(async () => {
    if(syncLock.current||scanLockRef.current||reviewLock.current)return
    syncLock.current=true
    setSyncing(true)
    try {
      const rep = await syncOfflineQueue(owner)
      setReport(rep)
      setBanner({ kind: 'synced', report: rep })
      if (rep.review.length > 0) setReviewOpen(true)
      await refreshPending()
    } catch {
      setBanner({ kind: 'error', message: 'Sync failed — try again when back online.' })
    } finally {
      syncLock.current=false
      setSyncing(false)
    }
  }, [owner,refreshPending])

  async function clearReviewedExpired(){
    if(!reviewedExpiredIds||syncLock.current||scanLockRef.current||reviewLock.current)return
    reviewLock.current=true;setReviewBusy(true)
    try{
      await clearExpiredNativeScans(owner,reviewedExpiredIds)
      setReviewedExpiredIds(null);await refreshPending()
    }catch(e){setBanner({kind:'error',message:e instanceof Error?e.message:'Expired records could not be cleared.'})}
    finally{reviewLock.current=false;setReviewBusy(false)}
  }

  async function markReviewed(){
    if(!report||!report.review.length||syncLock.current||scanLockRef.current||reviewLock.current)return
    reviewLock.current=true;setReviewBusy(true)
    try{setReport(await acknowledgeSyncReview(owner,report))}catch(e){setBanner({kind:'error',message:e instanceof Error?e.message:'Review could not be acknowledged.'});setReport(await readSyncReport(owner))}finally{reviewLock.current=false;setReviewBusy(false)}
  }

  // Auto-sync triggers (round 30): connectivity regain + app active. The queue
  // is only flushed when there is something to flush — a discrete trigger, so
  // failed batches simply stay queued for the next trigger (no retry storm).
  const autoSyncRef = useRef(false)
  useEffect(() => {
    let disposed=false
    const tryAutoSync = () => {
      if (disposed||autoSyncRef.current) return
      void readQueue(owner).then((q) => {
        if (disposed||!q.some(s=>!s.expired)) return
        autoSyncRef.current = true
        void handleSync().finally(() => {
          autoSyncRef.current = false
        })
      }).catch(()=>{})
    }
    const netUnsub = NetInfo.addEventListener((state) => {
      if (state.isConnected) tryAutoSync()
    })
    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void NetInfo.fetch().then((state) => {
          if (state.isConnected) tryAutoSync()
        })
      }
    })
    return () => {
      disposed=true
      netUnsub()
      appSub.remove()
    }
  }, [owner,handleSync])

  async function prepareColdRestart(){
    if(!eventId||!offlineConsent||coldPreparing||rosterBusy||scanLockRef.current||syncLock.current)return
    const target=eventId
    coldConsentRef.current=true;setColdPreparing(true);setColdNotice('')
    try{
      const cache=await enableColdRestartCapture(owner,target,()=>coldConsentRef.current&&captureActive.current&&selectedEventRef.current===target)
      if(selectedEventRef.current===target){setRoster(cache);setColdNotice('Offline restart capture authorized for this event until '+formatDateTime(cache.expiresAt)+'.')}
    }catch(e){if(e instanceof ApiClientError&&[401,403,404].includes(e.status))void disarmColdCapture().catch(()=>{});setColdNotice(e instanceof Error?e.message:'Could not prepare offline restart access.')}
    finally{coldConsentRef.current=false;setColdPreparing(false)}
  }
  async function disableColdRestart(){
    coldConsentRef.current=false;setColdPreparing(true);setColdNotice('')
    try{await disarmColdCapture();setColdNotice('Offline restart access disabled. Existing queued scans are unchanged.')}
    catch{setColdNotice('Could not verify offline restart access was disabled. Do not share this device.')}
    finally{setColdPreparing(false)}
  }
  const handleRoster = useCallback(async () => {
    if (!eventId || rosterBusy||coldPreparing||!offlineConsent||scanLockRef.current||syncLock.current) return
    setRosterBusy(true)
    try {
      const cache = await downloadRoster(owner,eventId,true)
      setRoster(cache)
      setBanner({ kind: 'roster', count: cache.count, savedAt: cache.savedAt })
      setVerdicts(await pendingVerdicts(owner,cache,eventId))
    } catch (err) {
      if(err instanceof ApiClientError&&[401,403,404].includes(err.status)){setRoster(null);setOfflineConsent(false);void disarmColdCapture().catch(()=>{})}
      setBanner({
        kind: 'error',
        message: err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Roster download failed.',
      })
    } finally {
      setRosterBusy(false)
    }
  }, [owner,eventId,rosterBusy,offlineConsent,coldPreparing])

  // Throttle the scanner: expo-camera keeps firing while a code is in view.

  const handleScan = useCallback(
    async (payload: string,manual=false) => {
      const trimmed = payload.trim()
      if (!captureActive.current||AppState.currentState!=='active'||!trimmed || !eventId || !deviceScanId || scanLockRef.current||syncLock.current||rosterBusy) return
      scanLockRef.current = true;setScanning(true)
      const clearManual=()=>{if(manual)setManualCode(value=>value.trim()===trimmed?'':value)}
      const clientScanId = `${deviceScanId}:${Date.now()}:${randomHex(4)}`
      const auth=roster?.captureAuthorization
      let scannerId:string|undefined
      try {
        scannerId=await readScannerRegistration(owner,eventId)
        const scan = await api.checkin.scan({ eventId,expectedUserId:owner,payload: trimmed, clientScanId, ...(scannerId?{deviceSessionId:scannerId}:{}), source: 'ONLINE' })
        setBanner({ kind: 'result', scan });clearManual()
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'NETWORK'&&err.status===0) {
          if(!offlineConsent){setBanner({kind:'error',message:'Offline capture is disabled. This scan was NOT saved or admitted. Enable offline capture on a trusted device.'});return}
          if(!scannerId||!validCaptureAuthorization(auth,owner,eventId)||auth.deviceSessionId!==scannerId){setBanner({kind:'error',message:'No current scanner authorization. Connect and download the offline roster first. This scan was NOT saved or admitted.'});return}
          try{
          const outcome = await enqueueOfflineScan(owner,{
            eventId,
            payload: trimmed,
            clientScanId,
            capturedOfflineAt: new Date().toISOString(),
            deviceSessionId:scannerId,
          })
          setPendingCount(outcome.pending);clearManual()
          if (outcome.duplicate) {
            setBanner({ kind: 'duplicate', payload: trimmed, pending: outcome.pending })
          } else {
            setBanner({
              kind: 'queued',
              payload: trimmed,
              pending: outcome.pending,
              droppedAtCap: outcome.droppedAtCap,
              verdict: await verifyOffline(roster?.eventId===eventId?roster:null, trimmed),
            })
          }
          setVerdicts(await pendingVerdicts(owner,roster,eventId))
          }catch(e){setBanner({kind:'error',message:e instanceof Error?e.message:'Offline scan was NOT saved.'})}
        } else {
          if(err instanceof ApiClientError&&[401,403,404].includes(err.status)){setRoster(null);setOfflineConsent(false);void disarmColdCapture().catch(()=>{});await invalidateRoster(owner,eventId).catch(()=>{})}
          setBanner({
            kind: 'error',
            message: err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Scan failed.',
          })
        }
      }finally{setTimeout(()=>{scanLockRef.current=false;setScanning(false)},1500)}
    },
    [owner,eventId,deviceScanId,roster,offlineConsent,rosterBusy]
  )

  // ── No event selected yet: manual entry (organizer staff fetch the event id
  //    from their dashboard — the scan API is org-permission scoped server-side).
  if (!eventId) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.setupCard}>
          <View style={styles.setupHero}><PremiumBackdrop mode="midnight"/>
            <TileGlyph kind="scanner" size={70}/>
            <Text style={styles.setupEyebrow}>✦  iEVENTPLUX EVENT ACCESS</Text>
            <Text style={styles.setupTitle}>Check-in, made seamless.</Text>
            <Text style={styles.setupHeroText}>Verify entry, welcome attendees and keep the event moving.</Text>
          </View>
          <Text style={styles.setupSectionTitle}>Select your event</Text>
          <Text style={styles.setupBody}>Enter the event ID from the organizer dashboard. The server checks your staff permissions before accepting scans.</Text>
          <TextInput
            style={styles.input}
            value={manualCode}
            onChangeText={setManualCode}
            placeholder="Event ID (cuid)"
            placeholderTextColor={styles.setupBody.color}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            style={[styles.button, manualCode.trim().length === 0 && styles.buttonDisabled]}
            disabled={manualCode.trim().length === 0}
            onPress={() => {setEventId(manualCode.trim());setManualCode('')}}
            accessibilityRole="button"
            accessibilityLabel="Start scanning for this event"
          >
            <Text style={styles.buttonText}>Start scanning</Text>
          </Pressable>
          <Text style={styles.setupHint}>
            With the event selected, download the offline roster — scans queue locally when the
            venue network drops and sync with conflict preservation when it returns.
          </Text>
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.scanHeading}><View style={styles.scanHeadingText}><Text style={styles.scanEyebrow}>✦  STAFF CHECK-IN</Text>
          <Text style={styles.scanTitle}>Welcome your guests.</Text><Text style={styles.scanSubtitle}>Scan a ticket QR or enter its code securely.</Text></View>
          <TileGlyph kind="scanner" size={48}/></View>
        <View style={styles.cameraWrap}>
          {!focused||!appActive?<View style={styles.center}><Text style={styles.setupBody}>Scanner paused.</Text></View>:permission === null ? (
            <View style={styles.center}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : permission.granted ? (
            // expo-camera barcode scanning works in Expo Go (RTMP publishing does
            // not — that requires a development build; see docs/NATIVE_MODULES.md).
            <View style={styles.cameraSurface}>
              <CameraView style={styles.camera} barcodeScannerSettings={{barcodeTypes:['qr']}}
                onBarcodeScanned={scanning||syncing?undefined:({data})=>{void handleScan(data)}}/>
              <View style={styles.scanOverlay} pointerEvents="none"><View style={styles.reticle}/></View>
            </View>
          ) : (
            <View style={styles.center}>
              <Text style={styles.permissionTitle}>Camera access needed</Text>
              <Text style={styles.setupBody}>Grant camera access to scan ticket QR codes.</Text>
              <Pressable style={styles.button} onPress={() => void requestPermission()} accessibilityRole="button">
                <Text style={styles.buttonText}>Grant camera access</Text>
              </Pressable>
            </View>
          )}
        </View>

        <BannerView banner={banner} eventId={eventId} />

        <View style={styles.manualHeading}><Text style={styles.manualHeadingTitle}>Enter code manually</Text><Text style={styles.manualHeadingHint}>When a camera scan isn't possible</Text></View>
        <View style={styles.manualRow}>
          <TextInput
            style={styles.manualInput}
            value={manualCode}
            onChangeText={setManualCode}
            placeholder="Manual code fallback (TKT-…)"
            placeholderTextColor={styles.setupBody.color}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Pressable
            style={styles.manualSubmit}
            disabled={!focused||!appActive||scanning||syncing||!deviceScanId||manualCode.trim().length === 0}
            onPress={() => void handleScan(manualCode.trim(),true)}
            accessibilityRole="button"
            accessibilityLabel="Submit manual ticket code"
          >
            <Text style={styles.buttonText}>Submit</Text>
          </Pressable>
        </View>

        <View style={styles.rosterRow}><View style={styles.rosterInfo}>
          <Text style={styles.rosterTitle}>Offline capture on a trusted device</Text>
          <Text style={styles.rosterNote}>Pending scans are not admissions. Ticket credentials use device-protected storage. Unreconciled scans remain assigned to your account across sign-out so you can recover them after signing in again. Sync before sharing or resetting this device. Enable only on a trusted staff device.</Text>
          <Text style={styles.rosterNote}>Download a roster while connected to authorize this scanner for up to 24 hours. Unreconciled credentials expire after 72 hours. Expired records cannot be replayed; check the server ledger or re-scan when connected.</Text>
          {legacyPending&&<Text style={styles.rosterNote}>Older unassigned pending scans were preserved but cannot be safely replayed. Contact your event administrator for reconciliation.</Text>}
          </View><Pressable style={styles.syncButton} accessibilityRole="switch" accessibilityState={{checked:offlineConsent}} disabled={coldPreparing} onPress={()=>{if(offlineConsent){coldConsentRef.current=false;void disableColdRestart()}setOfflineConsent(v=>!v)}}><Text style={styles.syncButtonText}>{offlineConsent?'Enabled':'Enable'}</Text></Pressable>
        </View>
        <View style={styles.reviewPanel} accessibilityLabel="Offline restart access">
          <Text style={styles.reviewHeading}>Prepare for an offline app restart</Text>
          <Text style={styles.reviewDetail}>On a trusted staff device only: authenticate with device biometrics to prepare this event for a capture-only restart. The permit expires within 24 hours. It does not restore your account session or confirm admissions.</Text>
          <Pressable accessibilityRole="button" style={[styles.syncButton,(!offlineConsent||coldPreparing||rosterBusy||syncing||scanning)&&styles.buttonDisabled]} disabled={!offlineConsent||coldPreparing||rosterBusy||syncing||scanning} onPress={()=>void prepareColdRestart()}><Text style={styles.syncButtonText}>{coldPreparing?'Preparing…':'Authorize offline restart'}</Text></Pressable>
          <Pressable accessibilityRole="button" style={styles.syncButton} disabled={coldPreparing} onPress={()=>void disableColdRestart()}><Text style={styles.syncButtonText}>Disable offline restart</Text></Pressable>
          {!!coldNotice&&<Text accessibilityRole="alert" style={styles.reviewDetail}>{coldNotice}</Text>}
        </View>
        {expiredIds.length>0&&<View style={styles.reviewPanel} accessibilityLabel="Expired pending scans">
          <Text style={styles.reviewHeading}>{expiredIds.length} expired scan records</Text>
          <Text style={styles.reviewDetail}>Ticket credentials have been removed. These records are not confirmed admissions.</Text>
          {reviewedExpiredIds?<><Text style={styles.reviewDetail}>Clear the {reviewedExpiredIds.length} reviewed expired records from this device? Server admission records are unchanged.</Text><Pressable style={styles.syncButton} accessibilityRole="button" disabled={reviewBusy||syncing||scanning} onPress={()=>void clearReviewedExpired()}><Text style={styles.syncButtonText}>Confirm clear expired records</Text></Pressable><Pressable style={styles.syncButton} accessibilityRole="button" disabled={reviewBusy} onPress={()=>setReviewedExpiredIds(null)}><Text style={styles.syncButtonText}>Cancel</Text></Pressable></>:<Pressable style={styles.syncButton} accessibilityRole="button" disabled={reviewBusy||syncing||scanning} onPress={()=>setReviewedExpiredIds([...expiredIds])}><Text style={styles.syncButtonText}>Review expired record cleanup</Text></Pressable>}
        </View>}
        {/* Offline roster (advisory verification source). */}
        <View style={styles.rosterRow}>
          <View style={styles.rosterInfo}>
            <Text style={styles.rosterTitle}>
              {roster
                ? `Roster · ${roster.count} tickets · saved ${formatDateTime(roster.savedAt)}`
                : 'No roster downloaded yet'}
            </Text>
            <Text style={styles.rosterNote}>
              {roster
                ? 'Exact credentials are matched against this private snapshot (advisory only). The server still decides admission.'
                : 'Download before doors open to get local verdicts while offline.'}
            </Text>
          </View>
          <Pressable
            style={[styles.syncButton, rosterBusy && styles.buttonDisabled]}
            disabled={rosterBusy||coldPreparing||!offlineConsent}
            onPress={() => void handleRoster()}
            accessibilityRole="button"
            accessibilityLabel={roster ? 'Refresh offline roster' : 'Download offline roster'}
          >
            {rosterBusy ? (
              <ActivityIndicator size="small" color={theme.colors.primaryDark} />
            ) : (
              <Text style={styles.syncButtonText}>{roster ? 'Refresh' : 'Download'}</Text>
            )}
          </Pressable>
        </View>

        {/* Review panel: last sync report + pending advisory verdicts. */}
        <Pressable
          style={styles.reviewToggle}
          onPress={() => setReviewOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={reviewOpen ? 'Hide sync review panel' : 'Show sync review panel'}
        >
          <Text style={styles.reviewToggleText}>
            {reviewOpen ? 'Hide' : 'Show'} review{report && report.review.length > 0 ? ` · ${report.review.length} to review` : ''}
            {verdicts.length > 0 ? ` · ${verdicts.length} queued` : ''}
          </Text>
        </Pressable>
        {reviewOpen && (
          <View style={styles.reviewPanel}>
            {report ? (
              <>
                <Text style={styles.reviewHeading}>
                  Last sync {formatDateTime(report.syncedAt)} — {report.synced} sent
                  {report.retained > 0 ? ` · ${report.retained} still queued` : ''}
                </Text>
                <Text style={styles.reviewDetail}>Review history contains scan references and server outcomes only. Records expire after seven days; consult the admission ledger for ticket details.</Text>
                {report.review.length === 0 ? (
                  <Text style={styles.reviewEmpty}>No conflicts, duplicates or invalid codes.</Text>
                ) : (
                  report.review.map((r,i) => (
                    <View key={r.clientScanId??`${r.syncedAt}-${i}`} style={styles.reviewItem}>
                      <Text style={[styles.reviewResult, { color: RESULT_COLORS[r.result] ?? theme.colors.textMuted }]}>
                        {r.result}{r.eventId?' · Event '+r.eventId:''}
                      </Text>
                      <Text style={styles.reviewDetail}>
                        {r.clientScanId?'Scan '+r.clientScanId+' · ':''}{formatDateTime(r.syncedAt)}
                      </Text>
                    </View>
                  ))
                )}
                {report.review.length>=500&&<Text style={styles.reviewDetail}>Review storage is full. Pending scans are preserved. Review these results before syncing more.</Text>}
                {report.review.length>0&&<Pressable style={styles.syncButton} accessibilityRole="button" disabled={reviewBusy||syncing||scanning} onPress={()=>void markReviewed()}><Text style={styles.syncButtonText}>Mark all displayed exceptions reviewed</Text></Pressable>}
              </>
            ) : (
              <Text style={styles.reviewEmpty}>No sync has run yet.</Text>
            )}
            {verdicts.length > 0 && (
              <>
                <Text style={styles.reviewHeading}>Queued offline ({verdicts.length}) — advisory verdicts</Text>
                {verdicts.map((v) => (
                  <View key={v.payload + v.capturedOfflineAt} style={styles.reviewItem}>
                    <Text style={[styles.reviewResult, { color: VERDICT_COLORS[v.verdict] }]}>
                      {v.verdict.replace(/_/g, ' ').toLowerCase()} · {v.payload}
                    </Text>
                    <Text style={styles.reviewDetail}>
                      {v.holder ? `${v.holder} — ` : ''}
                      {v.note}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          Event {eventId} · {pendingCount > 0 ? `${pendingCount} offline scan(s) queued` : 'queue empty'}
          {syncing ? ' · syncing…' : ''}
        </Text>
        <Pressable
          style={[styles.syncButton, (syncing || pendingCount === 0) && styles.buttonDisabled]}
          disabled={scanning||syncing || pendingCount === 0}
          onPress={() => void handleSync()}
          accessibilityRole="button"
          accessibilityLabel="Sync offline scans now"
        >
          {syncing ? (
            <ActivityIndicator size="small" color={theme.colors.primaryDark} />
          ) : (
            <Text style={styles.syncButtonText}>Sync now</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

function BannerView({ banner, eventId }: { banner: Banner | null; eventId: string }) {
 const styles=useAdaptiveStyles(baseStyles)

  if (!banner) {
    return (
      <View style={styles.bannerNeutral}>
        <Text style={styles.bannerNeutralText}>
          Scanning for event {eventId}. Point the camera at a ticket QR, or type the code below.
        </Text>
      </View>
    )
  }
  if (banner.kind === 'result') {
    const color = RESULT_COLORS[banner.scan.result] ?? theme.colors.textMuted
    return (
      <View style={[styles.banner, { backgroundColor: color }]}>
        <Text style={styles.bannerTitle}>{banner.scan.result}</Text>
        {banner.scan.ticket ? (
          <Text style={styles.bannerBody}>
            {banner.scan.ticket.holderName} · {banner.scan.ticket.ticketType} · {banner.scan.ticket.code}
          </Text>
        ) : null}
        <Text style={styles.bannerBody}>{banner.scan.detail}</Text>
      </View>
    )
  }
  if (banner.kind === 'queued') {
    const color = VERDICT_COLORS[banner.verdict.verdict]
    return (
      <View style={[styles.banner, { backgroundColor: color }]}>
        <Text style={styles.bannerTitle}>
          Queued offline ({banner.pending} pending) — {banner.verdict.verdict.replace(/_/g, ' ').toLowerCase()}
        </Text>
        <Text style={styles.bannerBody}>
          {banner.verdict.holder ? `${banner.verdict.holder} · ` : ''}
          {banner.verdict.note}
        </Text>
        {banner.droppedAtCap > 0 && (
          <Text style={styles.bannerBody}>Queue cap reached: {banner.droppedAtCap} oldest scan(s) dropped.</Text>
        )}
      </View>
    )
  }
  if (banner.kind === 'duplicate') {
    return (
      <View style={[styles.banner, { backgroundColor: theme.colors.warning }]}>
        <Text style={styles.bannerTitle}>Already queued ({banner.pending} pending)</Text>
        <Text style={styles.bannerBody}>
          This code is already in the offline queue; it will sync once.
        </Text>
      </View>
    )
  }
  if (banner.kind === 'synced') {
    return (
      <View style={[styles.banner, { backgroundColor: theme.colors.success }]}>
        <Text style={styles.bannerTitle}>
          Synced {banner.report.synced} offline scan(s)
          {banner.report.retained > 0 ? ` · ${banner.report.retained} still queued` : ''}
        </Text>
        {banner.report.review.length > 0 && (
          <Text style={styles.bannerBody}>
            {banner.report.review.length} result(s) need review — open the review panel below.
          </Text>
        )}
      </View>
    )
  }
  if (banner.kind === 'roster') {
    return (
      <View style={[styles.banner, { backgroundColor: theme.colors.primaryDark }]}>
        <Text style={styles.bannerTitle}>Roster saved · {banner.count} tickets</Text>
        <Text style={styles.bannerBody}>
          Saved {formatDateTime(banner.savedAt)} — offline scans now get local advisory verdicts.
        </Text>
      </View>
    )
  }
  return (
    <View style={[styles.banner, { backgroundColor: theme.colors.danger }]}>
      <Text style={styles.bannerTitle}>Scan error</Text>
      <Text style={styles.bannerBody}>{banner.message}</Text>
    </View>
  )
}

const baseStyles=StyleSheet.create({
  safe:{flex:1,backgroundColor:mobileDesign.canvas},
  scrollContent:{paddingTop:8,paddingHorizontal:10,paddingBottom:16,gap:8},
  setupCard:{flex:1,padding:12,justifyContent:'center',gap:10},
  setupHero:{backgroundColor:mobileDesign.forestDeep,borderRadius:12,padding:10,minHeight:100,justifyContent:'center',gap:7,overflow:'hidden'},
  setupEyebrow:{color:'#caf7e5',fontSize:10,fontWeight:'900',letterSpacing:1.3,marginTop:8},
  setupTitle:{fontSize:22,fontWeight:'800',color:'#fff',letterSpacing:-.5,lineHeight:28},
  setupHeroText:{fontSize:13,lineHeight:21,color:'#e3f6ed'},
  setupSectionTitle:{fontSize:19,color:mobileDesign.ink,fontWeight:'900',marginTop:7},
  setupBody:{color:mobileDesign.inkMuted,fontSize:13,lineHeight:21},
  setupHint:{color:mobileDesign.inkMuted,fontSize:11,lineHeight:20,backgroundColor:mobileDesign.mintSoft,padding:14,borderRadius:15},
  input:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,padding:8,minHeight:44,color:mobileDesign.ink,fontSize:14},
  button:{backgroundColor:mobileDesign.emerald,borderRadius:10,minHeight:44,paddingHorizontal:12,alignItems:'center',justifyContent:'center'},
  buttonDisabled:{opacity:.5},buttonText:{color:'#fff',fontSize:13,fontWeight:'900'},
  scanHeading:{flexDirection:'row',alignItems:'center',gap:14,justifyContent:'space-between'},scanHeadingText:{flex:1},
  scanEyebrow:{fontSize:10,fontWeight:'900',letterSpacing:1.2,color:mobileDesign.emerald},
  scanTitle:{fontSize:20,fontWeight:'900',color:mobileDesign.ink,letterSpacing:-.6,marginTop:5},
  scanSubtitle:{fontSize:12,color:mobileDesign.inkMuted,marginTop:6,lineHeight:19},
  cameraWrap:{height:280,backgroundColor:'#0a2830',borderRadius:24,overflow:'hidden',position:'relative',shadowColor:mobileDesign.shadow,shadowOpacity:.14,shadowRadius:17,shadowOffset:{width:0,height:9},elevation:4},
  cameraSurface:{flex:1,position:'relative'},camera:{flex:1},
  scanOverlay:{position:'absolute',top:0,left:0,right:0,bottom:0,justifyContent:'center',alignItems:'center'},
  reticle:{width:'62%',aspectRatio:1,borderWidth:2,borderColor:'#d7f9e2',borderRadius:22,backgroundColor:'transparent'},
  center:{flex:1,alignItems:'center',justifyContent:'center',padding:22},
  permissionTitle:{color:'#fff',fontSize:18,fontWeight:'900',marginBottom:10},
  banner:{padding:10,minHeight:54,borderRadius:12,gap:4},bannerTitle:{color:'#fff',fontSize:16,fontWeight:'900'},
  bannerBody:{color:'#fff',fontSize:12,lineHeight:19},
  bannerNeutral:{padding:14,backgroundColor:mobileDesign.mintSoft,borderRadius:16,borderWidth:1,borderColor:'#d2ebe0'},
  bannerNeutralText:{color:mobileDesign.emerald,fontSize:12,fontWeight:'700',lineHeight:19},
  manualHeading:{marginTop:7},manualHeadingTitle:{fontSize:16,color:mobileDesign.ink,fontWeight:'900'},
  manualHeadingHint:{fontSize:11,color:mobileDesign.inkMuted,marginTop:4},
  manualRow:{flexDirection:'row',gap:9},manualInput:{flex:1,minWidth:0,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,paddingHorizontal:10,minHeight:44,color:mobileDesign.ink,fontSize:13},
  manualSubmit:{backgroundColor:mobileDesign.emerald,borderRadius:10,paddingHorizontal:12,justifyContent:'center',minHeight:44},
  rosterRow:{flexDirection:'row',alignItems:'center',gap:8,padding:10,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',borderRadius:12},
  rosterInfo:{flex:1},rosterTitle:{color:mobileDesign.ink,fontSize:12,fontWeight:'900',lineHeight:18},
  rosterNote:{color:mobileDesign.inkMuted,fontSize:11,lineHeight:18,marginTop:6},
  reviewToggle:{paddingVertical:13,paddingHorizontal:14,borderRadius:15,backgroundColor:mobileDesign.mintSoft,alignItems:'center'},
  reviewToggleText:{color:mobileDesign.emerald,fontSize:12,fontWeight:'900',textAlign:'center'},
  reviewPanel:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,padding:10,gap:6},
  reviewHeading:{color:mobileDesign.ink,fontSize:13,fontWeight:'900',marginBottom:6},reviewEmpty:{color:mobileDesign.inkMuted,fontSize:11},
  reviewItem:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:mobileDesign.border},reviewResult:{fontSize:12,fontWeight:'900'},
  reviewDetail:{color:mobileDesign.inkMuted,fontSize:11,lineHeight:18,marginTop:4},
  footer:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:10,paddingVertical:7,borderTopWidth:1,borderTopColor:mobileDesign.border,backgroundColor:'#fff',gap:9},
  footerText:{color:mobileDesign.inkMuted,fontSize:11,flex:1,lineHeight:18},
  syncButton:{backgroundColor:mobileDesign.mintSoft,borderWidth:1,borderColor:'#bee2d2',borderRadius:14,paddingHorizontal:13,minHeight:45,minWidth:85,alignItems:'center',justifyContent:'center'},
  syncButtonText:{color:mobileDesign.emerald,fontWeight:'900',fontSize:12},
})
