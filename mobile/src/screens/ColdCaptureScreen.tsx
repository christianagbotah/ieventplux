import {useEffect,useRef,useState} from 'react'
import {AppState,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native'
import NetInfo from '@react-native-community/netinfo'
import {CameraView,useCameraPermissions} from 'expo-camera'
import {SafeAreaView} from 'react-native-safe-area-context'
import {theme} from '../theme'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {coldCaptureActive,lockColdCapture,openColdCapture,type ColdCaptureGrant} from '../lib/cold-checkin-grant'
import {enqueueColdRestartScan} from '../lib/checkin-offline'

/** Capture only. Never navigates into a signed-in surface or calls the API. */
export default function ColdCaptureScreen({onExit}:{onExit:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)
 const [grant,setGrant]=useState<ColdCaptureGrant|null>(null)
 const [offline,setOffline]=useState(false),[busy,setBusy]=useState(false)
 const [manual,setManual]=useState(''),[message,setMessage]=useState(''),[camera,setCamera]=useState(false)
 const [permission,requestPermission]=useCameraPermissions()
 const offlineRef=useRef(false),mounted=useRef(true),lock=useRef(false),grantRef=useRef<ColdCaptureGrant|null>(null)
 const active=()=>mounted.current&&offlineRef.current&&AppState.currentState==='active'
 const relock=()=>{lockColdCapture();grantRef.current=null;setGrant(null);setManual('');setCamera(false)}
 useEffect(()=>{
  mounted.current=true
  const net=NetInfo.addEventListener(state=>{
   const disconnected=state.isConnected===false||state.isInternetReachable===false
   offlineRef.current=disconnected;setOffline(disconnected)
   if(!disconnected){relock();setMessage('Connection restored. Exit and retry online sign-in to reconcile your scans.')}
  })
  const app=AppState.addEventListener('change',state=>{
   // OS biometric UI may temporarily make the app inactive. A live capture
   // grant is always locked when the app leaves the foreground.
   if(state!=='active'&&grantRef.current){relock();setMessage('Scanner locked. Authenticate again to continue.')}
  })
  return ()=>{mounted.current=false;offlineRef.current=false;lockColdCapture();net();app.remove()}
 },[])
 useEffect(()=>{
  if(!grant)return
  const timer=setTimeout(()=>{relock();setMessage('Offline capture authorization expired. Reconnect and authorize the scanner again.')},Math.max(0,Date.parse(grant.expiresAt)-Date.now()))
  return ()=>clearTimeout(timer)
 },[grant])
 async function unlock(){
  if(lock.current||!active())return
  lock.current=true;setBusy(true);setMessage('')
  try{
   const opened=await openColdCapture(()=>mounted.current&&offlineRef.current)
   if(!active()||!coldCaptureActive(opened)){lockColdCapture();return}
   grantRef.current=opened;setGrant(opened)
  }catch{if(mounted.current)setMessage('No usable offline restart permission, or device authentication was cancelled. Reconnect to enable it.')}
  finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 async function capture(payload:string){
  const current=grantRef.current,trimmed=payload.trim()
  if(!current||!trimmed||lock.current||!active()||!coldCaptureActive(current))return
  lock.current=true;setBusy(true)
  try{
   const result=await enqueueColdRestartScan(current,trimmed,()=>active()&&grantRef.current===current)
   if(mounted.current&&grantRef.current===current){setManual('');setCamera(false);setMessage(result.duplicate?'Already queued on this device. Not admitted.':'Saved for server verification. Not admitted.')}
  }catch(e){if(mounted.current)setMessage(e instanceof Error?e.message:'Could not save scan. It was not confirmed.')}
  finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
  <Text style={styles.title}>Offline restart capture</Text>
  <Text style={styles.body}>Restricted staff scanner. This does not sign you in or confirm admission. Reconnect and sign in to reconcile with the server.</Text>
  <View style={styles.card}>
   {!grant?<><Text style={styles.heading}>Unlock your prepared scanner</Text><Text style={styles.body}>Available only when offline, on a device explicitly authorized while connected, with device authentication.</Text><Pressable accessibilityRole="button" disabled={!offline||busy} style={[styles.primary,(!offline||busy)&&styles.disabled]} onPress={()=>void unlock()}><Text style={styles.primaryText}>{busy?'Unlocking…':'Authenticate and unlock'}</Text></Pressable></>:<>
    <Text style={styles.heading}>Event {grant.eventId}</Text><Text style={styles.body}>Expires {new Date(grant.expiresAt).toLocaleString()}. Captures remain pending until the server checks current staff and device permission.</Text>
    {camera&&permission?.granted?<View style={styles.camera}><CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={busy?undefined:({data})=>void capture(data)}/></View>:<Pressable accessibilityRole="button" disabled={busy} style={styles.secondary} onPress={()=>{if(permission?.granted)setCamera(true);else void requestPermission().then(p=>{if(p.granted&&grantRef.current===grant)setCamera(true)})}}><Text style={styles.secondaryText}>Scan ticket QR</Text></Pressable>}
    <TextInput accessibilityLabel="Ticket code" style={styles.input} value={manual} onChangeText={setManual} autoCapitalize="none" autoCorrect={false} maxLength={2048} placeholder="Ticket code or QR text" placeholderTextColor={styles.body.color}/>
    <Pressable accessibilityRole="button" disabled={busy||!manual.trim()} style={[styles.primary,(busy||!manual.trim())&&styles.disabled]} onPress={()=>void capture(manual)}><Text style={styles.primaryText}>{busy?'Saving…':'Queue ticket for verification'}</Text></Pressable>
    <Pressable accessibilityRole="button" style={styles.secondary} onPress={relock}><Text style={styles.secondaryText}>Lock scanner</Text></Pressable>
   </>}
   {!!message&&<Text accessibilityRole="alert" style={styles.body}>{message}</Text>}
  </View>
  <Pressable accessibilityRole="button" style={styles.secondary} onPress={()=>{relock();onExit()}}><Text style={styles.secondaryText}>Exit to connection screen</Text></Pressable>
 </ScrollView></SafeAreaView>
}
const baseStyles=StyleSheet.create({
 safe:{flex:1,backgroundColor:theme.colors.bg},content:{padding:20,gap:16},title:{fontSize:24,fontWeight:'800',color:theme.colors.text},heading:{fontSize:16,fontWeight:'700',color:theme.colors.text},body:{fontSize:14,lineHeight:21,color:theme.colors.textMuted},card:{padding:16,borderRadius:16,backgroundColor:theme.colors.card,gap:12},primary:{backgroundColor:theme.colors.primary,minHeight:48,borderRadius:12,alignItems:'center',justifyContent:'center',padding:12},primaryText:{color:'#fff',fontWeight:'700',textAlign:'center'},secondary:{borderWidth:1,borderColor:theme.colors.primary,minHeight:48,borderRadius:12,alignItems:'center',justifyContent:'center',padding:12},secondaryText:{fontWeight:'700',color:theme.colors.primaryDark,textAlign:'center'},input:{borderWidth:1,borderColor:theme.colors.textMuted,color:theme.colors.text,borderRadius:12,padding:12,minHeight:48},disabled:{opacity:.5},camera:{height:220,borderRadius:12,overflow:'hidden',backgroundColor:'#000'}
})
