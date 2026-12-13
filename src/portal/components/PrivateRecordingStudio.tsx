'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {api,ApiClientError} from '../api'
import {usePortal} from '../store'
import {PrivateReplayCertification} from './PrivateReplayCertification'
import {privateRecordingStatus,privateRecordingVerified,privateRecordingLabel,type PrivateRecordingStatus} from '../../../mobile/src/lib/private-recording-studio'
export function PrivateRecordingStudio({id,owner,busy:parentBusy}:{id:string;owner:string;busy:boolean}){
 const [data,setData]=useState<PrivateRecordingStatus|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[elevate,setElevate]=useState(false),[password,setPassword]=useState(''),[refresh,setRefresh]=useState(0)
 const lock=useRef(false),revision=useRef(0),active=useRef(false),confirm=useConfirm()
 const path='/broadcasts/'+encodeURIComponent(id)+'/recording-certification'
 useEffect(()=>{
  active.current=true;const rev=++revision.current
  setData(null);setPassword('');setElevate(false)
  const read=()=>void api.get<unknown>(path+'?expectedUserId='+encodeURIComponent(owner)).then(raw=>{if(active.current&&rev===revision.current&&!document.hidden)setData(privateRecordingStatus(raw))}).catch(()=>{if(active.current&&rev===revision.current)setData(null)})
  const hide=()=>{if(document.hidden){revision.current++;setPassword('');setElevate(false);setData(null)}else setRefresh(v=>v+1)}
  read();document.addEventListener('visibilitychange',hide)
  return()=>{active.current=false;revision.current++;document.removeEventListener('visibilitychange',hide)}
 },[id,owner,refresh])
 const action=async(kind:'VERIFY'|'ELEVATE')=>{
  if(lock.current||parentBusy||!active.current||document.hidden||usePortal.getState().user?.id!==owner||!data?.canVerify)return
  lock.current=true;setBusy(true);setNotice('');const rev=revision.current
  const current=()=>active.current&&revision.current===rev&&!document.hidden&&usePortal.getState().user?.id===owner
  try{
   if(kind==='ELEVATE'){
    const result=await api.post<{elevated:boolean}>('/auth/elevate',{password,expectedUserId:owner})
    if(result.elevated!==true)throw Error('Identity not confirmed.')
    if(current()){setElevate(false);setNotice('Identity confirmed. Select Verify private recording again.')}
   }else{
    if(!await confirm({title:'Verify private recording?',description:'Verify the independently selected recording. The provider must confirm disconnection and private recording identity. No public replay will be enabled.',confirmLabel:'Verify private recording',tone:'warning'})||!current())return
    const raw=await api.post<unknown>(path,{expectedUserId:owner,acknowledgePrivateTest:true})
    if(current()){if(!privateRecordingVerified(raw))throw Error('Recording verification not confirmed.');setNotice('Private recording verified. Public replay remains disabled.');setData(null);setRefresh(v=>v+1)}
   }
  }catch(e){if(current()){if(e instanceof ApiClientError&&e.code==='ELEVATION_REQUIRED'){setElevate(true);setNotice('Confirm your current password first.')}else{setNotice('Action not confirmed. Refresh status before another verification.');if(kind==='VERIFY'){setData(null);setRefresh(v=>v+1)}}}}
  finally{setPassword('');lock.current=false;if(active.current)setBusy(false)}
 }
 if(!data&&!notice)return null
 return <div className="min-w-0 space-y-2 rounded-xl border p-3">
  <h3 className="text-sm font-semibold">Private recording certification</h3>
  <p className="text-xs text-muted-foreground">Verify the independently selected recording after confirmed provider shutdown. No public replay is enabled.</p>
  {data&&<p role="status" className="text-sm">{privateRecordingLabel(data.state)}</p>}
  {data?.canVerify&&!elevate&&<Button size="sm" disabled={busy||parentBusy} onClick={()=>void action('VERIFY')}>Verify private recording</Button>}
  {data?.canVerify&&elevate&&<div className="space-y-2"><label className="block text-xs">Current password<input className="block w-full min-w-0 rounded-lg border bg-background p-2" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button size="sm" disabled={!password||busy||parentBusy} onClick={()=>void action('ELEVATE')}>Confirm identity</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>{setElevate(false);setPassword('')}}>Cancel</Button></div></div>}
  <Button size="sm" variant="outline" disabled={busy||parentBusy} onClick={()=>{setPassword('');setElevate(false);setRefresh(v=>v+1)}}>Refresh private status</Button>
  {data?.state==='RECORDING_VERIFIED'&&<PrivateReplayCertification key={owner+':'+id} id={id} owner={owner} onRefresh={()=>setRefresh(v=>v+1)}/>}
  {notice&&<p role="status" className="text-xs text-muted-foreground">{notice}</p>}
 </div>
}
