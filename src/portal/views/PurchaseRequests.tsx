"use client"
import {useEffect,useState,useRef} from 'react'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {navigate} from '../router'
import {usePortal} from '../store'
import {MarketplaceActivity} from '../components/MarketplaceActivity'
import {MarketplaceTestCheckout} from '../components/MarketplaceTestCheckout'
import {purchaseTracking,stockHoldLabel,requestDetailActions,requestDetailActionLabel,requestDetailActionDescription,type RequestDetailAction,type PurchaseRequestDetail} from '../lib/marketplace-requests'
const price=(n:number,currency:string)=> (currency==='GHS'?'₵':currency+' ')+(n/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})
export default function PurchaseRequests({id}:{id?:string}){
 const {user,booted}=usePortal()
 if(!booted)return <p className="p-4">Checking session…</p>
 if(!user)return <main className="p-4"><Button onClick={()=>navigate('/signin?continue='+encodeURIComponent('/purchase-requests'+(id?'/'+id:'')))}>Sign in to view purchase requests</Button></main>
 return <main className="mx-auto max-w-5xl min-w-0 space-y-3 p-3 sm:p-5"><h1 className="text-xl font-bold">{id?'Purchase request details':'Purchase requests'}</h1>{id?<Detail id={id} owner={user.id} key={user.id+':'+id}/>:<><p className="text-sm text-muted-foreground">Track your submitted requests and incoming seller requests.</p><MarketplaceActivity userId={user.id}/><Button variant="outline" onClick={()=>navigate('/shop')}>Continue shopping</Button></>}</main>
}
function Detail({id,owner}:{id:string;owner:string}){
 const [data,setData]=useState<PurchaseRequestDetail|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0)
 const generation=useRef(0),lock=useRef(false),active=useRef(false)
 const [acting,setActing]=useState(false),[actionError,setActionError]=useState(''),[notice,setNotice]=useState('')
 const confirm=useConfirm()
 const current=()=>active.current&&usePortal.getState().user?.id===owner
 const path='/marketplace/requests/'+encodeURIComponent(id)
 const suffix='?expectedUserId='+encodeURIComponent(owner)
 useEffect(()=>{active.current=true;const c=new AbortController(),g=++generation.current
 let loading=false
 const load=async()=>{if(lock.current||loading)return;loading=true;try{const r=await api.get<PurchaseRequestDetail>(path+suffix,{signal:c.signal});if(g===generation.current&&!c.signal.aborted&&current()){if(r.request.id!==id)throw Error('Unexpected request response.');setData(r);setError('')}}catch(e){if(g===generation.current&&!c.signal.aborted&&current()){setData(null);setError(e instanceof Error?e.message:'Request unavailable.')}}finally{loading=false;if(g===generation.current&&!c.signal.aborted&&current())setBusy(false)}}
 setBusy(true);void load();const t=setInterval(()=>{if(document.visibilityState==='visible')void load()},15000);return()=>{active.current=false;generation.current++;c.abort();clearInterval(t)}
 },[id,owner,revision])
 const act=async(action:RequestDetailAction)=>{
  if(!data||lock.current||!current()||!requestDetailActions(data).includes(action))return
  lock.current=true;setActing(true);setActionError('');setNotice('')
  try{
   const approved=await confirm({title:requestDetailActionLabel(action)+'?',description:requestDetailActionDescription(action),confirmLabel:requestDetailActionLabel(action)})
   if(!approved||!current())return
   if(action==='RESERVE')await api.post(path+'/hold'+suffix,{})
   else if(action==='RELEASE')await api.delete(path+'/hold'+suffix)
   else if(action==='PREPARE'){const result=await api.post<{checkoutEnabled:false;paymentCollected:false}>(path+'/checkout-draft'+suffix,{expectedTotalMinor:data.request.totalMinor});if(result.checkoutEnabled!==false||result.paymentCollected!==false)throw Error('Unexpected checkout response.')}
   else {const result=await api.patch<{request:{id:string;status:string}}>(path+suffix,{status:action});if(result.request.id!==id||result.request.status!==action)throw Error('Request status not confirmed.')}
   if(current())setNotice('Request updated. Refreshing the recorded status.')
  }catch(e){if(current())setActionError(e instanceof Error?e.message:'Unable to update request.')}
  finally{lock.current=false;if(current()){setActing(false);setRevision(v=>v+1)}}
 }
 const row=data?.request,state=row?purchaseTracking(row):null
 const card='min-w-0 space-y-2 rounded-xl border bg-card p-3 sm:p-4'
 return <><Button variant="ghost" size="sm" onClick={()=>navigate('/purchase-requests')}>All purchase requests</Button>{busy&&!row&&<p role="status">Loading request…</p>}{error&&<div role="alert" className={card}>{error}<Button variant="outline" onClick={()=>setRevision(v=>v+1)}>Retry</Button></div>}{data&&row&&state&&<div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)]"><section aria-label="Request status" className={card+" lg:col-span-2"}><p className="text-xs font-semibold text-primary">{data.seller?'INCOMING REQUEST':'YOUR PURCHASE REQUEST'}</p><h2 className="text-xl font-bold">{row.store.name}</h2><p className="font-semibold text-primary">{state.label}</p><p className="text-sm text-muted-foreground">{new Date(row.createdAt).toLocaleString()}</p><p className="break-all text-xs">Reference: <span className="select-all">{row.id}</span></p>{!state.terminal&&<div className="grid grid-cols-4 gap-2" aria-label={'Request progress '+state.step+' of 4'}>{['Requested','Acknowledged','Reserved','Reviewed'].map((label,i)=><div key={label} className="text-center"><div className={'h-1.5 rounded-full '+(i<state.step?'bg-primary':'bg-muted')}/><p className="mt-1 break-words text-[10px]">{label}</p></div>)}</div>}</section><section aria-label="Requested items" className={card}><h2 className="font-bold">Requested items ({row.unitCount})</h2>{row.items.map(item=><div key={item.variantId} className="flex items-start justify-between gap-3 border-b pb-2 text-sm"><div className="min-w-0"><p className="font-semibold break-words">{item.productName}</p><p className="text-xs text-muted-foreground">{item.variantTitle} · {item.quantity} × {price(item.unitPriceMinor,item.currency)}</p></div><strong className="shrink-0 whitespace-nowrap tabular-nums">{price(item.lineMinor,item.currency)}</strong></div>)}<div className="flex justify-between gap-3 font-bold"><span>Merchandise total</span><span className="shrink-0 tabular-nums text-primary">{price(row.totalMinor,row.currency)}</span></div></section><section aria-label="Payment and fulfilment" className={card+" self-start"}><h2 className="font-bold">Payment & fulfilment</h2><p className="text-sm text-muted-foreground">No payment collected. This is a purchase request, not a confirmed order.</p><p className="text-sm">{row.stockHold?'Stock hold: '+stockHoldLabel(row.stockHold):'No stock hold created.'}</p>{!data.seller&&row.stockHold?.checkoutDraft&&<MarketplaceTestCheckout key={owner+':'+id} id={id} owner={owner}/>}{actionError&&<p role="alert" className="text-sm text-destructive">{actionError}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}<div className="ievx-compact-action-row flex flex-wrap gap-2">{requestDetailActions(data).map(action=><Button key={action} variant={action==='ACKNOWLEDGED'||action==='RESERVE'?'default':'outline'} disabled={busy||acting} onClick={()=>void act(action)}>{requestDetailActionLabel(action)}</Button>)}</div><div className="ievx-compact-action-row flex flex-wrap gap-1 border-t pt-2"><Button variant="ghost" disabled={acting} onClick={()=>setRevision(v=>v+1)}>Refresh status</Button><Button variant="ghost" onClick={()=>navigate('/shop/'+encodeURIComponent(row.store.slug)+'?requests=1')}>{data.seller?'Manage in storefront':'Open storefront'}</Button></div></section></div>}</>
}
