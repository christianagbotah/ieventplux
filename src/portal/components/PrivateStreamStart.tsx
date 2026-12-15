'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {api,ApiClientError} from '../api'
import {usePortal} from '../store'
import {privateStartStatus,privateStartNotice,privateStartLabel,type PrivateStartStatus} from '../../../mobile/src/lib/private-stream-start'
export function PrivateStreamStart({id,owner,busy:parentBusy}:{id:string;owner:string;busy:boolean}){
 const [data,setData]=useState<PrivateStartStatus|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[elevate,setElevate]=useState(false),[password,setPassword]=useState(''),[refresh,setRefresh]=useState(0)
 const lock=useRef(false),revision=useRef(0),active=useRef(false),confirm=useConfirm()
 const path='/broadcasts/'+encodeURIComponent(id)+'/start-certification'
 useEffect(()=>{
  active.current=true;const rev=++revision.current
  const read=()=>void api.get<unknown>(path+'?expectedUserId='+encodeURIComponent(owner)).then(raw=>{if(active.current&&rev===revision.current&&!document.hidden)setData(privateStartStatus(raw))}).catch(()=>{if(active.current&&rev===revision.current)setData(null)})
  const hide=()=>{if(document.hidden){revision.current++;setPassword('');setElevate(false);setData(null)}else setRefresh(v=>v+1)}
  read();document.addEventListener('visibilitychange',hide)
  return()=>{active.current=false;revision.current++;document.removeEventListener('visibilitychange',hide)}
 },[id,owner,refresh])
 const action=async(kind:'START'|'ELEVATE')=>{
  if(lock.current||parentBusy||!active.current||document.hidden||usePortal.getState().user?.id!==owner||!data?.canStart)return
  lock.current=true;setBusy(true);setNotice('');const rev=revision.current
  const current=()=>active.current&&revision.current===rev&&!document.hidden&&usePortal.getState().user?.id===owner
  try{
   if(kind==='ELEVATE'){
    const result=await api.post<{elevated:boolean}>('/auth/elevate',{password,expectedUserId:owner})
    if(result.elevated!==true)throw Error('Identity not confirmed.')
    if(current()){setElevate(false);setNotice('Identity confirmed. Select Start private test again.')}
   }else{
    if(!await confirm({title:'Enable private test input?',description:'This opens a provider input for a three-minute local test window. Provider charges and delayed shutdown are possible. Public viewing is disabled. An operator must verify disconnection.',confirmLabel:'Start private test',tone:'warning'})||!current())return
    const raw=await api.post<unknown>(path,{expectedUserId:owner,acknowledgePrivateTest:true})
    if(current()){setNotice(privateStartNotice(raw));setData(null);setRefresh(v=>v+1)}
   }
  }catch(e){if(current()){if(e instanceof ApiClientError&&e.code==='ELEVATION_REQUIRED'){setElevate(true);setNotice('Confirm your current password first.')}else{setNotice('Action not confirmed. Refresh status before another start.');if(kind==='START'){setData(null);setRefresh(v=>v+1)}}}}
  finally{setPassword('');lock.current=false;if(active.current)setBusy(false)}
 }
 if(!data&&!notice)return null
 return <div className="min-w-0 space-y-2 rounded-xl border p-3">
  <h3 className="text-sm font-semibold">Private encoder certification</h3>
  <p className="text-xs text-muted-foreground">Operator-selected test only. Not a public broadcast or proof of video delivery.</p>
  {data&&<p role="status" className="text-sm">{privateStartLabel(data.state)}{data.deadline?' · Local shutdown deadline '+new Date(data.deadline).toLocaleTimeString():''}</p>}
  {data?.canStart&&!elevate&&<Button size="sm" disabled={busy||parentBusy} onClick={()=>void action('START')}>Start private test</Button>}
  {data?.canStart&&elevate&&<div className="space-y-2"><label className="block text-xs">Current password<input className="block w-full min-w-0 rounded-lg border bg-background p-2" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button size="sm" disabled={!password||busy||parentBusy} onClick={()=>void action('ELEVATE')}>Confirm identity</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>{setElevate(false);setPassword('')}}>Cancel</Button></div></div>}
  <Button size="sm" variant="outline" disabled={busy||parentBusy} onClick={()=>{setPassword('');setElevate(false);setRefresh(v=>v+1)}}>Refresh private status</Button>
  {notice&&<p role="status" className="text-xs text-muted-foreground">{notice}</p>}
 </div>
}
