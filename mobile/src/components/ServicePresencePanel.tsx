import {useEffect,useRef,useState,useCallback} from 'react'
import {AppState,Pressable,StyleSheet,Text,View} from 'react-native'
import {useIsFocused} from '@react-navigation/native'
import * as Location from 'expo-location'
import {api} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
type Session={sessionId:string;community:string;expiresAt:string}
async function getPin(start:boolean){
 const permission=start?await Location.requestForegroundPermissionsAsync():await Location.getForegroundPermissionsAsync()
 if(!permission.granted)throw new Error('Location permission denied or unavailable.')
 const p=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced})
 return {latitude:Math.round(p.coords.latitude*100)/100,longitude:Math.round(p.coords.longitude*100)/100}
}
export function ServicePresencePanel({providerId,enabled}:{providerId:string;enabled:boolean}){
 const focused=useIsFocused(),styles=useAdaptiveStyles(baseStyles)
 const [session,setSession]=useState<Session|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const current=useRef<Session|null>(null),revision=useRef(0),running=useRef(false),mounted=useRef(true)
 const stopRemote=useCallback(async(id:string)=>{
  try{await api.serviceAreas.presence(providerId,{action:'STOP',sessionId:id})}
  catch{try{await api.serviceAreas.presence(providerId,{action:'STOP',sessionId:id})}catch{/* lease expiry is server enforced */}}
 },[providerId])
 const stop=useCallback((message='Current-community sharing stopped. If offline, the server lease expires within 90 seconds.')=>{
  revision.current++;const old=current.current;current.current=null
  if(old)void stopRemote(old.sessionId)
  if(mounted.current){setSession(null);setBusy(false);setNotice(message)}
 },[stopRemote])
 const foreground=()=>AppState.currentState==='active'
 const refresh=useCallback(async(start:boolean)=>{
  if(running.current||!enabled||!focused||!foreground()||!start&&!current.current)return
  const token=++revision.current,old=current.current
  running.current=true
  if(start){setBusy(true);setNotice('')}
  try{
   const pin=await getPin(start)
   if(!mounted.current||revision.current!==token)return
   if(!foreground()){stop('Return to the app and start sharing again.');return}
   const next=await api.serviceAreas.presence(providerId,start?{action:'START',consent:true,...pin}:{action:'HEARTBEAT',sessionId:old!.sessionId,...pin})
   if(!mounted.current||revision.current!==token||!foreground()){void stopRemote(next.sessionId);return}
   current.current=next;setSession(next);setNotice('Sharing your approximate public community, not a precise device location.')
  }catch(e){if(mounted.current&&revision.current===token)stop(e instanceof Error?e.message:'Location sharing unavailable.')}
  finally{running.current=false;if(mounted.current&&revision.current===token)setBusy(false)}
 },[enabled,focused,providerId,stop,stopRemote])
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;revision.current++;const old=current.current;current.current=null;if(old)void stopRemote(old.sessionId)}},[stopRemote])
 useEffect(()=>{if((!enabled||!focused)&&(current.current||running.current))stop('Sharing stopped when availability ended or you left this screen.')},[enabled,focused,stop])
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state==='background'&&(current.current||running.current)||state!=='active'&&current.current)stop('Sharing stopped when the app left the foreground.')});return()=>sub.remove()},[stop])
 useEffect(()=>{if(!session)return;const timer=setInterval(()=>void refresh(false),30000);return()=>clearInterval(timer)},[!!session,refresh])
 const disabled=!enabled||busy
 return <View style={styles.wrap}><Text style={styles.title}>Share current community</Text>
  <Text style={styles.body}>Optional foreground sharing. Updates the nearest public community every 30 seconds for up to 15 minutes. Nearby customers see the community name only. No background tracking or location history.</Text>
  {session?<><Text style={styles.body}>Current community: {session.community}</Text><Pressable accessibilityRole="button" style={styles.button} onPress={()=>stop()}><Text style={styles.buttonText}>Stop sharing</Text></Pressable></>:<Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} style={[styles.button,disabled&&{opacity:.45}]} onPress={()=>void refresh(true)}><Text style={styles.buttonText}>{busy?'Finding community…':'Start sharing for this session'}</Text></Pressable>}
  {!enabled&&<Text style={styles.body}>Save community consent, publish your approved eligible profile and mark yourself available first.</Text>}
  {!!notice&&<Text accessibilityRole="alert" style={styles.body}>{notice}</Text>}
 </View>
}
const baseStyles=StyleSheet.create({wrap:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,padding:12,gap:8},title:{fontWeight:'700',fontSize:15,color:'#16382f'},body:{fontSize:13,lineHeight:19,color:'#23473b'},button:{borderWidth:1,borderColor:'#146b50',borderRadius:10,padding:12},buttonText:{fontSize:14,fontWeight:'700',color:'#146b50'}})
