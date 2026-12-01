import {useCallback,useEffect,useRef,useState} from 'react'
import {AppState,Pressable,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {api} from '../api/client'
import {ActionDialog,type ActionPrompt} from './ActionDialog'
import {validDriverInvitation} from '../lib/driver-invitation-view'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'

export function TransportDriverInvite({providerId,vehicleId,owner}:{providerId:string;vehicleId:string;owner:string}){
 const styles=useAdaptiveStyles(baseStyles)
 const [token,setToken]=useState(''),[expires,setExpires]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[prompt,setPrompt]=useState<ActionPrompt|null>(null)
 const active=useRef(false),lock=useRef(false),generation=useRef(0)
 const hide=()=>{generation.current++;setToken('');setExpires('');setPrompt(null)}
 useFocusEffect(useCallback(()=>{active.current=true;setBusy(lock.current);const subscription=AppState.addEventListener('change',state=>{if(state!=='active')hide()});return()=>{active.current=false;hide();subscription.remove()}},[owner,providerId,vehicleId]))
 useEffect(()=>{if(!expires)return;const t=setTimeout(()=>{hide();setNotice('Invitation expired.')},Math.max(0,Date.parse(expires)-Date.now()));return()=>clearTimeout(t)},[expires])
 async function create(){
  if(!active.current||lock.current||AppState.currentState!=='active')return
  lock.current=true;const rev=++generation.current;setBusy(true);setNotice('')
  try{const r=await api.driverAssignments.invite(providerId,vehicleId,owner);if(!active.current||rev!==generation.current||AppState.currentState!=='active')return;if(!validDriverInvitation(r))throw Error('Invitation not confirmed. Review your driver roster before retrying.');setToken(r.token);setExpires(r.item.expiresAt)}
  catch(e){if(active.current&&rev===generation.current)setNotice(e instanceof Error?e.message:'Invitation failed.')}
  finally{lock.current=false;if(active.current){setBusy(false);setPrompt(null)}}
 }
 return <View style={styles.card}><Text style={styles.body}>Private roster invitation. Share only with the intended driver. This is not a licence or commercial authorization.</Text>{token?<><Text selectable style={styles.token}>{token}</Text><Text style={styles.body}>Expires {new Date(expires).toLocaleTimeString('en-GH',{timeZone:'Africa/Accra'})} (Ghana). Long press to copy. Shown once.</Text><Pressable accessibilityRole="button" style={styles.button} onPress={hide}><Text style={styles.action}>Hide code</Text></Pressable></>:<Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={()=>setPrompt({title:'Create private driver invitation?',description:'The single-use code expires after 30 minutes. The intended driver must accept explicitly. No commercial dispatch or driving authorization is granted.',confirmLabel:'Create invitation',onConfirm:()=>void create()})}><Text style={styles.action}>{busy?'Creating…':'Create driver invitation'}</Text></Pressable>}{!!notice&&<Text accessibilityRole="alert" style={styles.body}>{notice}</Text>}<ActionDialog prompt={prompt} busy={busy} onDismiss={()=>setPrompt(null)}/></View>
}
const baseStyles=StyleSheet.create({card:{gap:8,padding:12,borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,backgroundColor:'#fff'},body:{color:'#23473b',fontSize:13,lineHeight:19},token:{color:'#16382f',fontWeight:'700',fontSize:15},button:{minHeight:44,justifyContent:'center'},action:{color:'#146b50',fontWeight:'700'}})
