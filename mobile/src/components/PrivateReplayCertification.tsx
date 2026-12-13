import {useCallback,useEffect,useRef,useState} from 'react'
import {AppState,Pressable,StyleSheet,Text,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {useVideoPlayer,VideoView} from 'expo-video'
import {api} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {validReplayPlayerGrant,type ReplayPlayerGrant} from '../lib/private-replay-player'

export function PrivateReplayCertification({id,owner,onRefresh}:{id:string;owner:string;onRefresh:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)
 const [available,setAvailable]=useState(false),[grant,setGrant]=useState<ReplayPlayerGrant|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0)
 const generation=useRef(0),active=useRef(false),lock=useRef(false)
 useFocusEffect(useCallback(()=>{
  let alive=true
  const check=()=>{
   active.current=AppState.currentState==='active'
   const rev=++generation.current
   setGrant(null);setAvailable(false);setError('');setBusy(false)
   if(active.current)void api.broadcasts.replayCertificationStatus(id,owner).then(r=>{if(alive&&active.current&&rev===generation.current)setAvailable(r.available===true)}).catch(()=>{})
  }
  check()
  const sub=AppState.addEventListener('change',check)
  return()=>{alive=false;active.current=false;generation.current++;sub.remove();setGrant(null)}
 },[id,owner,reload]))
 useEffect(()=>{
  if(!grant)return
  const timer=setTimeout(()=>{setGrant(null);setError('Private playback window ended.')},Math.max(0,Date.parse(grant.expiresAt)-Date.now()))
  return()=>clearTimeout(timer)
 },[grant])
 const start=async()=>{
  if(!active.current||!available||lock.current||AppState.currentState!=='active')return
  lock.current=true;setBusy(true);setError('')
  const rev=++generation.current
  try{
   const result=await api.broadcasts.replayCertificationGrant(id,owner)
   if(!active.current||rev!==generation.current)return
   if(!validReplayPlayerGrant(result))throw Error('Invalid private playback grant.')
   setGrant(result)
  }catch{if(active.current&&rev===generation.current)setError('Private replay certification unavailable. No automatic retry.')}
  finally{lock.current=false;if(active.current)setBusy(false)}
 }
 return <View style={styles.card}>
  {grant?<ReplayVideo source={grant.hlsUrl} onError={()=>{setGrant(null);setError('Private video could not play. No automatic retry.')}}/>:<View style={styles.stage}><Text style={styles.stageText}>{available?'Verified recording: private organizer test':'Real replay is not available for this account.'}</Text><Pressable accessibilityRole="button" accessibilityState={{disabled:busy}} disabled={busy} style={styles.button} onPress={available?()=>void start():()=>{setReload(v=>v+1);onRefresh()}}><Text style={styles.buttonText}>{available?(busy?'Requesting player…':'Test private replay'):'Refresh status'}</Text></Pressable></View>}
  <Text style={styles.note}>Private certification only. No public replay is enabled. Authorization expires after at most two minutes; actual provider delivery and billing are not yet certified.</Text>
  {grant&&<Pressable accessibilityRole="button" style={styles.button} onPress={()=>{generation.current++;setGrant(null)}}><Text style={styles.buttonText}>Close private player</Text></Pressable>}
  {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
 </View>
}
function ReplayVideo({source,onError}:{source:string;onError:()=>void}){
 const player=useVideoPlayer(source,p=>{p.staysActiveInBackground=false;p.loop=false;p.muted=false})
 const fail=useRef(onError)
 useEffect(()=>{fail.current=onError},[onError])
 useEffect(()=>{
  const sub=player.addListener('statusChange',event=>{if(event.status==='error')fail.current()})
  return()=>{sub.remove();player.pause()}
 },[player])
 return <VideoView player={player} style={{width:'100%',aspectRatio:16/9,backgroundColor:'#000'}} contentFit="contain" nativeControls allowsFullscreen={false}/>
}
const baseStyles=StyleSheet.create({card:{backgroundColor:'#fff',borderRadius:16,overflow:'hidden',gap:10,paddingBottom:12},stage:{aspectRatio:16/9,backgroundColor:'#000',alignItems:'center',justifyContent:'center',padding:12,gap:10},stageText:{color:'#fff',textAlign:'center',fontSize:15,fontWeight:'600'},button:{alignSelf:'center',backgroundColor:'#087d6b',minHeight:44,justifyContent:'center',paddingHorizontal:16,paddingVertical:8,borderRadius:22},buttonText:{color:'#fff',fontWeight:'700',textAlign:'center'},note:{fontSize:12,lineHeight:18,color:'#526477',marginHorizontal:12},error:{fontSize:13,color:'#a72b25',marginHorizontal:12}})
