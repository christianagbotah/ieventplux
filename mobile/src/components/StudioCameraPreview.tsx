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
   {canPreview?<CameraView style={StyleSheet.absoluteFill} mode="picture" facing={facing}
    onCameraReady={()=>setReady(true)} onMountError={()=>{setEnabled(false);setReady(false);setError('The camera could not open. Close other camera apps and try again.')}}/>:null}
   <SafeAreaView pointerEvents="box-none" style={styles.safe}>
    <View style={styles.header}>
     <View style={styles.cameraIdentity}>
      <Text style={styles.title} accessibilityRole="header">Camera preview</Text>
      <View style={styles.status}><Text style={styles.statusText}>PREVIEW ONLY</Text></View>
     </View>
     <Pressable style={styles.closeControl} accessibilityRole="button" accessibilityLabel="Close camera preview" onPress={close}>
      <Text style={styles.closeGlyph} accessibilityElementsHidden importantForAccessibility="no">×</Text>
     </Pressable>
    </View>
    {!canPreview?<ScrollView style={styles.center} contentContainerStyle={styles.centerContent}>
      <Text style={styles.intro}>Check your framing before a broadcast.</Text>
      {error?<Text accessibilityRole="alert" style={styles.permissionNote}>{error}</Text>:null}
      <Pressable accessibilityRole="button" accessibilityLabel="Preview camera" accessibilityState={{disabled:pending,busy:pending}} disabled={pending} style={styles.startControl} onPress={()=>void start()}>
       <View style={styles.shutterRing} accessible={false}><View style={styles.shutterCenter}/></View>
       <Text style={styles.controlText}>{pending?'Checking camera…':'Preview camera'}</Text>
      </Pressable>
      {permission?.canAskAgain===false&&!permission.granted?<Pressable accessibilityRole="button" style={styles.control} onPress={()=>void settings()}><Text style={styles.controlText}>Open device settings</Text></Pressable>:null}
    </ScrollView>:<View pointerEvents="none" style={styles.spacer}/>}
    <View style={styles.footer}>
     <Text style={styles.note} accessibilityLiveRegion="polite">{canPreview&&!ready?'Starting camera… ':''}Local only. No recording or broadcast.</Text>
     {canPreview?<Pressable accessibilityRole="button" accessibilityLabel="Switch preview camera" accessibilityState={{disabled:!ready}} disabled={!ready} style={[styles.control,!ready&&styles.pendingControl]} onPress={()=>{setReady(false);setFacing(v=>v==='front'?'back':'front')}}>
      <Text style={styles.flipGlyph} accessibilityElementsHidden importantForAccessibility="no">↻</Text>
      <Text style={styles.controlText}>Flip</Text>
     </Pressable>:null}
    </View>
   </SafeAreaView>
  </View>
 </Modal>
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#100f15'},
 safe:{flex:1,gap:14,paddingHorizontal:16,paddingVertical:12},
 header:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:12},
 cameraIdentity:{flexShrink:1,alignItems:'flex-start',gap:5,borderRadius:14,backgroundColor:'rgba(17,13,22,0.84)',paddingHorizontal:11,paddingVertical:8},
 title:{color:'#fff',fontSize:17,lineHeight:23,fontWeight:'900'},
 status:{borderRadius:12,backgroundColor:'#94214b',paddingHorizontal:8,paddingVertical:3},
 statusText:{color:'#fff',fontSize:10,lineHeight:14,fontWeight:'900',letterSpacing:1},
 closeControl:{width:48,height:48,borderRadius:24,justifyContent:'center',alignItems:'center',backgroundColor:'#9b264c'},
 closeGlyph:{color:'#fff',fontSize:29,lineHeight:34,fontWeight:'600'},
 intro:{color:'#fff',fontSize:20,lineHeight:27,fontWeight:'800',textAlign:'center'},
 permissionNote:{color:'#f5dfeb',fontSize:14,lineHeight:21,textAlign:'center'},
 footer:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:10,borderRadius:21,padding:9,backgroundColor:'rgba(17,13,22,0.85)'},
 note:{flex:1,minWidth:140,color:'#f5e9f0',fontSize:13,lineHeight:19,paddingLeft:7},
 control:{minHeight:48,minWidth:68,borderRadius:24,gap:4,flexDirection:'row',paddingHorizontal:11,justifyContent:'center',alignItems:'center',backgroundColor:'#3e283a'},
 pendingControl:{opacity:.65},
 flipGlyph:{color:'#ffb5d2',fontSize:19,lineHeight:23,fontWeight:'800'},
 startControl:{minHeight:82,alignItems:'center',justifyContent:'center',gap:7,paddingHorizontal:14},
 shutterRing:{width:57,height:57,borderRadius:29,borderWidth:2,borderColor:'#ffe3ef',alignItems:'center',justifyContent:'center'},
 shutterCenter:{width:42,height:42,borderRadius:21,backgroundColor:'#c93870'},
 controlText:{color:'#fff',fontSize:14,fontWeight:'800'},
 center:{flex:1},centerContent:{flexGrow:1,justifyContent:'center',alignItems:'center',padding:16,gap:14},spacer:{flex:1},
})
