'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {usePortal} from '../store'
import {validReplayPlayerGrant,type ReplayPlayerGrant} from '../../../mobile/src/lib/private-replay-player'

/** Explicit organizer-only certification. No token is persisted or auto-renewed. */
export function PrivateReplayCertification({id,owner,onRefresh}:{id:string;owner:string;onRefresh:()=>void}){
 const [available,setAvailable]=useState(false),[grant,setGrant]=useState<ReplayPlayerGrant|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0)
 const generation=useRef(0),lock=useRef(false)
 useEffect(()=>{
  let alive=true
  const revision=++generation.current
  const close=()=>{generation.current++;setGrant(null);setError('');setBusy(false)}
  const hide=()=>{if(document.hidden)close()}
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',close)
  void api.get<{available:boolean}>(`/broadcasts/${encodeURIComponent(id)}/replay-certification?expectedUserId=${encodeURIComponent(owner)}`).then(r=>{if(alive&&generation.current===revision)setAvailable(r.available===true)}).catch(()=>{})
  return()=>{alive=false;generation.current++;document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',close)}
 },[id,owner,reload])
 useEffect(()=>{
  if(!grant)return
  const timer=window.setTimeout(()=>{setGrant(null);setError('Private playback window ended. Start another only if needed.')},Math.max(0,Date.parse(grant.expiresAt)-Date.now()))
  return()=>window.clearTimeout(timer)
 },[grant])
 const start=async()=>{
  if(!available||lock.current||document.hidden||usePortal.getState().user?.id!==owner)return
  lock.current=true;setBusy(true);setError('')
  const rev=++generation.current
  try{
   const result=await api.post<unknown>(`/broadcasts/${encodeURIComponent(id)}/replay-certification`,{expectedUserId:owner})
   if(rev!==generation.current||document.hidden||usePortal.getState().user?.id!==owner)return
   if(!validReplayPlayerGrant(result))throw Error('Invalid playback grant.')
   setGrant(result)
  }catch{if(rev===generation.current)setError('Private replay certification unavailable. No automatic retry.')}
  finally{lock.current=false;if(rev===generation.current)setBusy(false)}
 }
 return <div className="overflow-hidden rounded-2xl border bg-card">
  {grant?<iframe className="aspect-video w-full border-0 bg-black" title="Private recording certification" src={grant.iframeUrl} referrerPolicy="no-referrer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen/>:<div className="flex aspect-video flex-col items-center justify-center gap-3 bg-black p-4 text-center text-white"><p>{available?'Verified recording: private organizer test':'Real replay is not available for this account.'}</p>{available?<Button disabled={busy} onClick={()=>void start()}>{busy?'Requesting private player…':'Test private replay'}</Button>:<Button variant="outline" onClick={()=>{setReload(v=>v+1);onRefresh()}}>Refresh status</Button>}</div>}
  <div className="space-y-2 p-3 text-xs text-muted-foreground"><p>Private certification only. No public replay is enabled. Playback authorization expires after at most two minutes; actual provider delivery and billing are not yet certified.</p>{grant&&<Button size="sm" variant="outline" onClick={()=>{setGrant(null);generation.current++}}>Close private player</Button>}{error&&<p role="alert" className="text-destructive">{error}</p>}</div>
 </div>
}
