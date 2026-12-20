'use client'
import {useEffect,useRef,useState,useCallback} from 'react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
type Session={sessionId:string;community:string;expiresAt:string}
function getPin():Promise<{latitude:number;longitude:number}>{
 return new Promise((resolve,reject)=>{
  if(!navigator.geolocation){reject(new Error('Location access unavailable.'));return}
  navigator.geolocation.getCurrentPosition(p=>resolve({latitude:Math.round(p.coords.latitude*100)/100,longitude:Math.round(p.coords.longitude*100)/100}),()=>reject(new Error('Location permission denied or unavailable.')),{enableHighAccuracy:false,timeout:12000,maximumAge:0})
 })
}
export function ServicePresencePanel({providerId,enabled}:{providerId:string;enabled:boolean}){
 const path='/service-providers/'+encodeURIComponent(providerId)+'/presence'
 const [session,setSession]=useState<Session|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const current=useRef<Session|null>(null),revision=useRef(0),running=useRef(false),mounted=useRef(true)
 const stopRemote=useCallback(async(id:string)=>{
  try{await api.patch(path,{action:'STOP',sessionId:id})}
  catch{try{await api.patch(path,{action:'STOP',sessionId:id})}catch{/* 90-second server lease expires independently */}}
 },[path])
 const stop=useCallback((message='Current-community sharing stopped. If offline, the server lease expires within 90 seconds.')=>{
  revision.current++;const old=current.current;current.current=null
  if(old)void stopRemote(old.sessionId)
  if(mounted.current){setSession(null);setBusy(false);setNotice(message)}
 },[stopRemote])
 const refresh=useCallback(async(start:boolean)=>{
  if(running.current||!enabled||document.visibilityState!=='visible'||!start&&!current.current)return
  const token=++revision.current,old=current.current
  running.current=true
  if(start){setBusy(true);setNotice('')}
  try{
   const pin=await getPin()
   if(!mounted.current||revision.current!==token)return
   if(document.visibilityState!=='visible'){stop('Return to the page and start sharing again.');return}
   const next=await api.patch<Session>(path,start?{action:'START',consent:true,...pin}:{action:'HEARTBEAT',sessionId:old!.sessionId,...pin})
   if(!mounted.current||revision.current!==token||document.visibilityState!=='visible'){void stopRemote(next.sessionId);return}
   current.current=next;setSession(next);setNotice('Sharing your approximate public community, not a precise device location.')
  }catch(e){if(mounted.current&&revision.current===token)stop(e instanceof Error?e.message:'Location sharing unavailable.')}
  finally{running.current=false;if(mounted.current&&revision.current===token)setBusy(false)}
 },[enabled,path,stop,stopRemote])
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;revision.current++;const old=current.current;current.current=null;if(old)void stopRemote(old.sessionId)}},[stopRemote])
 useEffect(()=>{if(!enabled&&(current.current||running.current))stop('Availability or community consent ended.')},[enabled,stop])
 useEffect(()=>{
  const hidden=()=>{if(document.visibilityState!=='visible'&&(current.current||running.current))stop('Sharing stopped when you left the page.')}
  document.addEventListener('visibilitychange',hidden)
  return()=>document.removeEventListener('visibilitychange',hidden)
 },[stop])
 useEffect(()=>{if(!session)return;const timer=setInterval(()=>void refresh(false),30000);return()=>clearInterval(timer)},[!!session,refresh])
 return <div className="space-y-2 rounded-lg border p-3">
  <h4 className="font-semibold">Share current community</h4>
  <p className="text-xs text-muted-foreground">Optional foreground sharing for approved, available providers. The nearest public community is refreshed every 30 seconds for up to 15 minutes. Nearby customers see its name only. No background tracking or location history.</p>
  {session?<><p className="text-sm">Current community: {session.community}</p><Button type="button" variant="outline" onClick={()=>stop()}>Stop sharing</Button></>:<Button type="button" variant="outline" disabled={!enabled||busy} onClick={()=>void refresh(true)}>{busy?'Finding community…':'Start sharing for this session'}</Button>}
  {!enabled&&<p className="text-xs text-muted-foreground">Save community consent, publish your approved eligible profile and mark yourself available first.</p>}
  {notice&&<p role="status" className="text-xs">{notice}</p>}
 </div>
}
