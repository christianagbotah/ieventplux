import {useEffect,useRef,useState} from 'react'
import {AppState,Linking,Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native'
import {useIsFocused} from '@react-navigation/native'
import {CameraView,useCameraPermissions} from 'expo-camera'
import {SafeAreaView} from 'react-native-safe-area-context'
import {cameraPreviewAllowed,ensureDevicePermission} from '../lib/meeting-device-access'

/** The device camera is used for framing only; no media is persisted or sent. */
export function StudioCameraPreview({open,onClose}:{open:boolean;onClose:()=>void}){
 const focused=useIsFocused()
 const [foreground,setForeground]=useState(AppState.currentState==='active')
 const [permission,askPermission,readPermission]=useCameraPermissions()
 const [enabled,setEnabled]=useState(false)
 const [ready,setReady]=useState(false)
 const [facing,setFacing]=useState<'front'|'back'>('front')
 const [pending,setPending]=useState(false)
 const [error,setError]=useState('')
 const revision=useRef(0),request=useRef(false)
 const shown=open&&focused
 const granted=shown&&permission?.granted===true
 const canPreview=cameraPreviewAllowed(focused,foreground,enabled,granted)
 const close=()=>{revision.current++;setEnabled(false);setPending(false);setReady(false);onClose()}

 useEffect(()=>{
  revision.current++
  setEnabled(false);setReady(false);setFacing('front');setPending(false);setError('')
  if(!shown)return
  setForeground(AppState.currentState==='active')
  const sub=AppState.addEventListener('change',state=>{
   setForeground(state==='active')
   if(state==='background'){revision.current++;setPending(false);setEnabled(false);setReady(false)}
   if(state==='active')void readPermission().catch(()=>{})
  })
  return()=>{revision.current++;sub.remove()}
 },[shown,readPermission])

 useEffect(()=>{
  if(!canPreview||ready)return
  const timeout=setTimeout(()=>{
   setEnabled(false)
   setError('The camera did not start. Check device permissions and try again.')
  },12000)
  return()=>clearTimeout(timeout)
 },[canPreview,ready,facing])

 const start=async()=>{
  if(request.current||!shown||!foreground)return
  request.current=true
  const current=revision.current
  setPending(true);setError('');setReady(false)
  try{
   const result=await ensureDevicePermission(readPermission,askPermission)
   if(revision.current!==current)return
   if(result.granted)setEnabled(true)
   else setError(result.canAskAgain?'Allow camera access to preview your framing.':'Camera access is blocked. You can allow it in your device settings.')
  }catch{if(revision.current===current)setError('Camera access could not be checked. Try again.')}
  finally{request.current=false;if(revision.current===current)setPending(false)}
 }
 const settings=async()=>{try{await Linking.openSettings()}catch{setError('Open your device settings to allow camera access.')}}
 return <Modal visible={shown} presentationStyle="fullScreen" animationType="fade" onRequestClose={close}>
  <View style={styles.screen} accessibilityViewIsModal>
   {canPreview?<CameraView key={facing} style={StyleSheet.absoluteFill} mode="picture" facing={facing}
    onCameraReady={()=>setReady(true)} onMountError={()=>{setEnabled(false);setReady(false);setError('The camera could not open. Close other camera apps and try again.')}}/>:null}
   <SafeAreaView pointerEvents="box-none" style={styles.safe}>
    <View style={styles.bar}><Text style={styles.title} accessibilityRole="header">Camera preview</Text>
     <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel="Close camera preview" onPress={close}><Text style={styles.controlText}>Close</Text></Pressable>
    </View>
    {!canPreview?<ScrollView style={styles.center} contentContainerStyle={styles.centerContent}>
      <Text style={styles.intro}>Check your framing before a broadcast.</Text>
      {error?<Text accessibilityRole="alert" style={styles.permissionNote}>{error}</Text>:null}
      <Pressable accessibilityRole="button" accessibilityState={{disabled:pending,busy:pending}} disabled={pending} style={styles.cta} onPress={()=>void start()}><Text style={styles.controlText}>{pending?'Checking camera…':'Preview camera'}</Text></Pressable>
      {permission?.canAskAgain===false&&!permission.granted?<Pressable accessibilityRole="button" style={styles.control} onPress={()=>void settings()}><Text style={styles.controlText}>Open device settings</Text></Pressable>:null}
    </ScrollView>:<View pointerEvents="none" style={styles.spacer}/>}
    <View style={styles.bar}><Text style={styles.note} accessibilityLiveRegion="polite">{canPreview&&!ready?'Starting camera… ':''}Local only. No recording or broadcast.</Text>
     {canPreview?<Pressable accessibilityRole="button" accessibilityLabel="Switch preview camera" accessibilityState={{disabled:!ready}} disabled={!ready} style={styles.control} onPress={()=>{setReady(false);setFacing(v=>v==='front'?'back':'front')}}><Text style={styles.controlText}>Flip</Text></Pressable>:null}
    </View>
   </SafeAreaView>
  </View>
 </Modal>
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#0b151b'},
 safe:{flex:1,gap:12,padding:12},
 bar:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,backgroundColor:'#10272d',padding:10,borderRadius:14},
 title:{flex:1,minWidth:125,color:'#fff',fontSize:19,fontWeight:'800'},
 intro:{color:'#fff',fontSize:19,fontWeight:'800',textAlign:'center'},
 permissionNote:{color:'#e2f5ef',fontSize:14,lineHeight:21,textAlign:'center'},
 note:{flex:1,minWidth:140,color:'#e2f5ef',fontSize:14,lineHeight:21},
 control:{minHeight:44,minWidth:55,borderRadius:12,paddingHorizontal:12,justifyContent:'center',alignItems:'center',backgroundColor:'#28444a'},
 cta:{minHeight:48,borderRadius:24,paddingHorizontal:18,justifyContent:'center',alignItems:'center',backgroundColor:'#07695c'},
 controlText:{color:'#fff',fontSize:14,fontWeight:'800'},
 center:{flex:1},centerContent:{flexGrow:1,justifyContent:'center',alignItems:'center',padding:16,gap:14},spacer:{flex:1},
})
