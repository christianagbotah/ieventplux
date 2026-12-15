'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api,apiErrorMessage} from '../api'
import {usePortal} from '../store'

type ModelRow={productId:string;productName:string;productRevision:string;storeName:string;revision:string;status:string;origin:string;byteSize:number;updatedAt:string;inactive:boolean}
type Inventory={models:ModelRow[];limit:number;more:boolean}

export function SellerModelInventory({owner}:{owner:string}){
 const [open,setOpen]=useState(false),[data,setData]=useState<Inventory|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState<ModelRow|null>(null)
 const [notice,setNotice]=useState('')
 const epoch=useRef(0),lock=useRef(false),controller=useRef<AbortController|null>(null)
 const active=useCallback(()=>usePortal.getState().user?.id===owner,[owner])
 const run=useCallback(async(action:(signal:AbortSignal,valid:()=>boolean)=>Promise<void>)=>{
  if(lock.current||!active())return
  lock.current=true;setBusy(true);setError('')
  const abort=new AbortController(),request=++epoch.current
  controller.current=abort
  const valid=()=>request===epoch.current&&!abort.signal.aborted&&active()
  try{await action(abort.signal,valid)}
  catch(e){if(valid())setError(e instanceof Error?e.message:'Model inventory unavailable.')}
  finally{if(request===epoch.current){lock.current=false;controller.current=null;if(valid())setBusy(false)}}
 },[active])
 const load=useCallback(async(signal:AbortSignal,valid:()=>boolean)=>{
  const result=await api.get<Inventory>('/marketplace/models?expectedUserId='+encodeURIComponent(owner),{signal})
  if(valid())setData(result)
 },[owner])
 useEffect(()=>{
  if(open)void run(load)
  return ()=>{epoch.current++;controller.current?.abort();controller.current=null;lock.current=false}
 },[open,run,load])
 const remove=()=>run(async(signal,valid)=>{
  const row=confirm
  if(!row||!active())return
  const response=await fetch('/api/v1/marketplace/products/'+encodeURIComponent(row.productId)+'/model',{
   method:'DELETE',credentials:'same-origin',signal,
   headers:{'x-expected-user-id':owner,'x-expected-product-revision':row.productRevision,'x-expected-model-revision':row.revision,Accept:'application/json'},
  })
  const result=await response.json().catch(()=>null)
  if(!valid())return
  if(!response.ok){if(response.status===409){setConfirm(null);setData(null)}throw Error(apiErrorMessage(response.status,result))}
  setConfirm(null);setData(current=>current?{...current,models:current.models.filter(item=>item.productId!==row.productId)}:null)
  setNotice('Saved model removed. Product photos and listing information are unchanged.')
  await load(signal,valid)
 })
 return <section className="space-y-3 rounded-xl border bg-card p-3" aria-label="Saved 3D model inventory">
  <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0 flex-1"><h2 className="font-semibold">Saved 3D models</h2><p className="text-xs text-muted-foreground">Review your saved model slots across every store, including retired listings.</p></div><Button type="button" variant="outline" aria-expanded={open} disabled={busy} onClick={()=>{setOpen(v=>!v);setConfirm(null);setNotice('')}}>{open?'Close inventory':'Manage saved models'}</Button></div>
  {open&&<>
   {data&&<p className="text-sm font-medium tabular-nums">{data.more?'100+':data.models.length} saved / {data.limit} slots</p>}
   {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
   {error&&<div role="alert" className="space-y-2 text-sm text-destructive"><p>{error}</p><Button type="button" variant="outline" disabled={busy} onClick={()=>void run(load)}>Refresh inventory</Button></div>}
   {busy&&<p role="status" className="text-sm text-muted-foreground">Updating inventory…</p>}
   {data?.models.length===0&&<p className="text-sm text-muted-foreground">No saved models. Add one from a product’s model tools.</p>}
   {data?.models.map(row=><div key={row.productId} className="space-y-2 rounded-lg border p-3">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words font-medium">{row.productName}</p><p className="break-words text-xs text-muted-foreground">{row.storeName} · {Math.ceil(row.byteSize/1024)} KB</p><p className="text-xs text-muted-foreground">{row.inactive?'Inactive listing':row.status==='PUBLISHED'?'Published':'Private draft'} · {row.origin==='AI_ASSISTED'?'AI-assisted':row.origin==='SELLER_SUPPLIED'?'Seller supplied':'Origin undeclared'}</p></div><Button type="button" variant="outline" disabled={busy||!!confirm} onClick={()=>{setConfirm(row);setNotice('')}}>Remove model</Button></div>
    {confirm?.productId===row.productId&&<div role="group" aria-label="Confirm saved model removal" className="space-y-2 border-t pt-2"><p className="text-sm">Remove this saved model? It will no longer be available for preview. Product photos and listing details will remain.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setConfirm(null)}>Cancel</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>void remove()}>Confirm remove model</Button></div></div>}
   </div>)}
   {data?.more&&<p className="text-xs text-muted-foreground">Additional saved records exist. Refresh after removing unused models.</p>}
   {data&&!error&&<Button type="button" variant="ghost" disabled={busy||!!confirm} onClick={()=>void run(load)}>Refresh inventory</Button>}
  </>}
 </section>
}
