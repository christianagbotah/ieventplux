'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {api} from '../api'
import {usePortal} from '../store'
import {validDriverInvitation} from '../../../mobile/src/lib/driver-invitation-view'

export function TransportDriverInvite({providerId,vehicleId,owner}:{providerId:string;vehicleId:string;owner:string}){
 const [token,setToken]=useState(''),[expires,setExpires]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const confirm=useConfirm(),active=useRef(false),lock=useRef(false),generation=useRef(0)
 const current=()=>active.current&&usePortal.getState().user?.id===owner&&!document.hidden
 const hide=()=>{generation.current++;setToken('');setExpires('')}
 useEffect(()=>{active.current=true;const clear=()=>{if(document.hidden)hide()};document.addEventListener('visibilitychange',clear);return()=>{active.current=false;generation.current++;document.removeEventListener('visibilitychange',clear)}},[owner,providerId,vehicleId])
 useEffect(()=>{if(!expires)return;const timer=setTimeout(()=>{hide();setNotice('Invitation expired.')},Math.max(0,Date.parse(expires)-Date.now()));return()=>clearTimeout(timer)},[expires])
 async function create(){
  if(lock.current||!current())return;lock.current=true;setBusy(true);setNotice('');const rev=++generation.current
  try{
   if(!await confirm({title:'Create private driver invitation?',description:'The single-use code expires in 30 minutes and must be accepted by the intended driver. No driving authorization or dispatch is granted.',confirmLabel:'Create invitation'})||!current()||rev!==generation.current)return
   const r=await api.post<unknown>('/service-providers/'+encodeURIComponent(providerId)+'/vehicles/'+encodeURIComponent(vehicleId)+'/driver-invitation?expectedUserId='+encodeURIComponent(owner),{})
   if(!current()||rev!==generation.current)return
   if(!validDriverInvitation(r))throw Error('Invitation not confirmed. Review your driver roster before retrying.')
   setToken(r.token);setExpires(r.item.expiresAt)
  }catch(e){if(current()&&rev===generation.current)setNotice(e instanceof Error?e.message:'Invitation failed.')}finally{lock.current=false;if(active.current)setBusy(false)}
 }
 async function copy(){if(!current()||!token||Date.parse(expires)<=Date.now())return;try{await navigator.clipboard.writeText(token);if(current())setNotice('Invitation copied.')}catch{if(current())setNotice('Select the code to copy it manually.')}}
 return <div className="space-y-2 rounded-lg border p-3">
 <p className="text-xs text-muted-foreground">Private roster only. Share an invitation exclusively with the intended driver. It is not a driving licence or dispatch authorization.</p>
 {!token?<Button size="sm" variant="outline" disabled={busy} onClick={()=>void create()}>{busy?'Creating…':'Create driver invitation'}</Button>:<><p className="break-all rounded-md bg-muted p-2 font-mono text-sm select-all">{token}</p><p className="text-xs">Expires {new Date(expires).toLocaleTimeString('en-GH',{timeZone:'Africa/Accra'})} (Ghana). The code is shown once; do not post it publicly.</p><Button size="sm" variant="outline" onClick={()=>void copy()}>Copy invitation</Button><Button size="sm" variant="ghost" onClick={hide}>Hide code</Button></>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}</div>
}
