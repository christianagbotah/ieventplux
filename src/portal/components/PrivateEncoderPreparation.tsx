'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {api,ApiClientError} from '../api'
import {usePortal} from '../store'
type Status={available:true;state:'UNPREPARED'|'DISABLED'|'RECONCILIATION_REQUIRED';canProvision:boolean;canReveal:boolean}
type Credentials={ingestUrl:string;streamKey:string}
function status(raw:unknown):Status|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const r=raw as Status
 return r.available===true&&['UNPREPARED','DISABLED','RECONCILIATION_REQUIRED'].includes(r.state)&&typeof r.canProvision==='boolean'&&typeof r.canReveal==='boolean'&&(!r.canProvision||r.state==='UNPREPARED')&&(!r.canReveal||r.state==='DISABLED')?r:null
}
function credentials(raw:unknown):Credentials|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const r=raw as Credentials&{publicBroadcastEnabled?:unknown}
 return r.publicBroadcastEnabled===false&&r.ingestUrl==='rtmps://live.cloudflare.com:443/live/'&&typeof r.streamKey==='string'&&/^[A-Za-z0-9_-]{24,256}$/.test(r.streamKey)?{ingestUrl:r.ingestUrl,streamKey:r.streamKey}:null
}
export function PrivateEncoderPreparation({id,owner,busy:parentBusy,onPrepared}:{id:string;owner:string;busy:boolean;onPrepared:()=>void}){
 const [data,setData]=useState<Status|null>(null),[secret,setSecret]=useState<Credentials|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[elevate,setElevate]=useState(false),[password,setPassword]=useState(''),[refresh,setRefresh]=useState(0)
 const revision=useRef(0),lock=useRef(false),active=useRef(false),confirm=useConfirm()
 const path='/broadcasts/'+encodeURIComponent(id)+'/encoder-certification'
 useEffect(()=>{
  active.current=true;const rev=++revision.current
  setData(null);setSecret(null);setPassword('');setElevate(false)
  const clear=()=>{revision.current++;setSecret(null);setPassword('');setElevate(false);setData(null)}
  const visibility=()=>{if(document.hidden)clear();else setRefresh(v=>v+1)}
  const focus=()=>setRefresh(v=>v+1)
  document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',clear);window.addEventListener('blur',clear);window.addEventListener('focus',focus)
  void api.get<unknown>(path+'?expectedUserId='+encodeURIComponent(owner)).then(raw=>{if(active.current&&rev===revision.current&&!document.hidden)setData(status(raw))}).catch(()=>{})
  return()=>{active.current=false;revision.current++;document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',clear);window.removeEventListener('blur',clear);window.removeEventListener('focus',focus)}
 },[id,owner,refresh])
 useEffect(()=>{if(!secret)return;const timer=setTimeout(()=>setSecret(null),60000);return()=>clearTimeout(timer)},[secret])
 const act=async(kind:'PROVISION'|'REVEAL'|'ELEVATE')=>{
  if(!data||lock.current||parentBusy||document.hidden||usePortal.getState().user?.id!==owner)return
  if(kind==='PROVISION'&&!data.canProvision||kind==='REVEAL'&&!data.canReveal||kind==='ELEVATE'&&!password)return
  lock.current=true;setBusy(true);setSecret(null);setNotice('');const rev=revision.current
  const current=()=>active.current&&rev===revision.current&&!document.hidden&&usePortal.getState().user?.id===owner
  try{
   if(kind==='ELEVATE'){
    const result=await api.post<{elevated:boolean}>('/auth/elevate',{password,expectedUserId:owner})
    if(result.elevated!==true)throw Error('Confirmation unavailable.')
    if(current()){setElevate(false);setNotice('Identity confirmed. Select the private encoder action again.')}
   }else{
    if(!await confirm({title:kind==='PROVISION'?'Prepare private encoder input?':'Reveal private encoder settings?',description:kind==='PROVISION'?'Reserve a three-minute test window and create a disabled provider input. No public stream is enabled. An uncertain provider result must be reconciled, not retried.':'Display the private ingest key for up to 60 seconds. Use it only in your trusted encoder; do not share it. The input remains disabled until the separate start action.',confirmLabel:kind==='PROVISION'?'Prepare private input':'Reveal settings',tone:'warning'})||!current())return
    const raw=await api.post<unknown>(path,{action:kind,expectedUserId:owner,acknowledgePrivateTest:true})
    if(!current())return
    if(kind==='REVEAL'){const value=credentials(raw);if(!value)throw Error('Invalid encoder settings.');setSecret(value)}
    else{const result=raw as {state?:unknown;publicBroadcastEnabled?:unknown};if(result?.publicBroadcastEnabled!==false||!['DISABLED','UNKNOWN'].includes(String(result.state)))throw Error('Preparation not confirmed.');setNotice(result.state==='DISABLED'?'Private input prepared. Reveal settings before starting.':'Input preparation uncertain. Independent reconciliation required.');setData(null);setRefresh(v=>v+1);onPrepared()}
   }
  }catch(e){if(current()){if(e instanceof ApiClientError&&e.code==='ELEVATION_REQUIRED'){setElevate(true);setNotice('Confirm your current password first.')}else{setNotice('Private encoder action not confirmed. Refresh status; do not repeat uncertain provisioning.');setData(null);setRefresh(v=>v+1)}}}
  finally{setPassword('');lock.current=false;if(active.current)setBusy(false)}
 }
 if(!data&&!notice)return null
 return <div className="min-w-0 space-y-2 rounded-xl border p-3">
  <h3 className="font-semibold text-sm">Private external encoder preparation</h3>
  <p className="text-xs text-muted-foreground">Prepare an independently scoped RTMPS input for a trusted external encoder. This is not in-app camera publishing or public delivery.</p>
  {data&&<p role="status" className="text-sm">{data.state==='UNPREPARED'?'Private input not prepared':data.state==='DISABLED'?'Disabled input verified':'Independent review required'}</p>}
  {!elevate&&data?.canProvision&&<Button size="sm" disabled={busy||parentBusy} onClick={()=>void act('PROVISION')}>Prepare private input</Button>}
  {!elevate&&data?.canReveal&&!secret&&<Button size="sm" disabled={busy||parentBusy} onClick={()=>void act('REVEAL')}>Reveal encoder settings</Button>}
  {elevate&&<div className="space-y-2"><label className="block text-xs">Current password<input type="password" autoComplete="current-password" className="block w-full min-w-0 rounded-lg border bg-background p-2" value={password} onChange={e=>setPassword(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button size="sm" disabled={!password||busy||parentBusy} onClick={()=>void act('ELEVATE')}>Confirm identity</Button><Button size="sm" variant="outline" onClick={()=>{setPassword('');setElevate(false)}}>Cancel</Button></div></div>}
  {secret&&<div className="space-y-2 rounded-lg border p-2"><p className="text-xs">Private settings · automatically hidden after 60 seconds or when leaving the window.</p><label className="block text-xs">RTMPS address<input readOnly value={secret.ingestUrl} className="block w-full min-w-0 rounded-md border bg-background p-2 font-mono"/></label><label className="block text-xs">Stream key<input readOnly autoComplete="off" value={secret.streamKey} className="block w-full min-w-0 rounded-md border bg-background p-2 font-mono"/></label><Button size="sm" variant="outline" onClick={()=>setSecret(null)}>Hide private settings</Button></div>}
  <Button size="sm" variant="outline" disabled={busy||parentBusy} onClick={()=>setRefresh(v=>v+1)}>Refresh encoder status</Button>
  {notice&&<p role="status" className="text-xs text-muted-foreground">{notice}</p>}
 </div>
}
