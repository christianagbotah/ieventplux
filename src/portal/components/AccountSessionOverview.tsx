'use client'
import {useCallback,useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import type {SessionOverview} from '../../../mobile/src/lib/account-session'

export default function AccountSessionOverview({owner}:{owner:string}){
 const [data,setData]=useState<SessionOverview|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(true)
 const refresh=useCallback(()=>setRevision(n=>n+1),[])
 useEffect(()=>{
  const controller=new AbortController()
  setBusy(true);setData(null);setError('')
  void api.get<SessionOverview>('/me/sessions?expectedUserId='+encodeURIComponent(owner),{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setData(r)}).catch(()=>{if(!controller.signal.aborted)setError('Sign-in sessions unavailable. Refresh to retry.')}).finally(()=>{if(!controller.signal.aborted)setBusy(false)})
  return()=>controller.abort()
 },[owner,revision])
 return <section className="space-y-3 rounded-xl border p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Sign-in sessions</h3><Button variant="outline" size="sm" disabled={busy} onClick={refresh}>{busy?'Refreshing…':'Refresh'}</Button></div>
  <p className="text-xs text-muted-foreground">Unexpired sign-ins, not a list of devices currently online. Recorded activity can be older than actual use. Notification registration is separate.</p>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {data&&<><p className="text-xs text-muted-foreground">{data.total} unexpired sign-in sessions{data.hasMore?' · showing 50':''}</p>{data.items.map((row,i)=><div key={i} className="space-y-1 rounded-lg border p-3"><p className="text-sm font-semibold">{row.device}{row.current?' · Current session':''}</p><p className="text-xs text-muted-foreground">Signed in {new Date(row.createdAt).toLocaleString()}</p><p className="text-xs text-muted-foreground">Last recorded activity {new Date(row.lastSeenAt).toLocaleString()}</p><p className="text-xs text-muted-foreground">Expires {new Date(row.expiresAt).toLocaleString()}</p></div>)}</>}
  <p className="text-xs text-muted-foreground">Remote sign-out is not available from this list yet.</p>
 </section>
}
