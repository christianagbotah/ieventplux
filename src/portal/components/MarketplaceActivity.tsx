'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {navigate} from '../router'
import {usePortal} from '../store'
import {money} from '../format'
import {purchaseTracking,type MarketplaceActivity as Activity} from '../lib/marketplace-requests'
const price=money
export function MarketplaceActivity({userId}:{userId:string}){return <ScopedActivity key={userId} userId={userId}/>}
function ScopedActivity({userId}:{userId:string}){
 const [role,setRole]=useState<'buyer'|'seller'>('buyer')
 const [data,setData]=useState<Activity|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const epoch=useRef(0),[pages,setPages]=useState<string[]>([])
 const cursor=pages.at(-1)
 const resetPage=()=>{epoch.current++;setData(null);setPages([])}
 const goPage=(next:string|null)=>{epoch.current++;setData(null);setPages(old=>next?[...old,next]:old.slice(0,-1))}
 const load=useCallback(async()=>{
  const seq=++epoch.current;setBusy(true);setError('')
  try{const result=await api.get<Activity>('/marketplace/activity?role='+role+(cursor?'&cursor='+encodeURIComponent(cursor):'')+'&expectedUserId='+encodeURIComponent(userId));if(seq===epoch.current&&usePortal.getState().user?.id===userId){if(result.role!==role||result.checkoutEnabled!==false)throw new Error('Activity changed. Refresh again.');setData(result)}}
  catch(e){if(seq===epoch.current){setData(null);setError(e instanceof Error?e.message:'Could not load purchase activity.')}}
  finally{if(seq===epoch.current)setBusy(false)}
 },[role,userId,cursor])
 useEffect(()=>{setData(null);void load();const refresh=()=>{if(document.visibilityState==='visible')void load()};const t=window.setInterval(refresh,15000);window.addEventListener('ievx:marketplace-changed',refresh);return()=>{epoch.current++;clearInterval(t);window.removeEventListener('ievx:marketplace-changed',refresh)}},[load])
 return <section className="space-y-3 rounded-xl border bg-card p-3" aria-label="Purchase activity">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Purchase activity</h2><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load()}>Refresh</Button></div>
  <div className="flex gap-2"><Button size="sm" variant={role==='buyer'?'default':'outline'} onClick={()=>{if(role!=='buyer'){resetPage();setRole('buyer')}}}>My requests</Button><Button size="sm" variant={role==='seller'?'default':'outline'} onClick={()=>{if(role!=='seller'){resetPage();setRole('seller')}}}>Incoming requests</Button></div>
  <p className="text-xs text-muted-foreground">Track seller responses, reservations and checkout drafts. A request is not a paid or confirmed order.</p>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {busy&&!data&&<p role="status">Loading activity…</p>}
  {data?.role===role&&data.requests.length===0&&<p className="text-sm text-muted-foreground">No purchase requests yet.</p>}
  {data?.role===role&&data.requests.map(row=>{const state=purchaseTracking(row);return <article key={row.id} className="space-y-2 rounded-lg border p-3"><div className="flex justify-between gap-2"><strong>{row.store.name}</strong><strong>{price(row.totalMinor,row.currency)}</strong></div><p className="text-xs break-all text-muted-foreground">Reference: {row.id} · {new Date(row.createdAt).toLocaleString()}</p><p className="text-sm font-semibold">{state.label}</p>{!state.terminal&&<div className="grid grid-cols-4 gap-1" aria-label={'Checkout progress '+state.step+' of 4'}>{['Requested','Acknowledged','Reserved','Reviewed'].map((label,i)=><div key={label} className="min-w-0 text-center"><div className={'h-1.5 rounded-full '+(i<state.step?'bg-primary':'bg-muted')}/><span className="text-[10px] break-words">{label}</span></div>)}</div>}{row.items.map(item=><div key={item.variantId} className="flex justify-between gap-2 text-xs"><span>{item.productName} · {item.variantTitle} × {item.quantity}</span><span>{price(item.lineMinor,item.currency)}</span></div>)}<Button variant="outline" size="sm" onClick={()=>navigate('/purchase-requests/'+encodeURIComponent(row.id))}>{role==='seller'?'Manage request':'View request'}</Button></article>})}
  <div className="flex flex-wrap items-center gap-2">{pages.length>0&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>goPage(null)}>Newer requests</Button>}<span className="text-xs text-muted-foreground">Page {pages.length+1}</span>{data?.nextCursor&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>goPage(data.nextCursor!)}>Older requests</Button>}{pages.length>0&&<Button variant="ghost" size="sm" onClick={resetPage}>Back to latest</Button>}</div>
 </section>
}
