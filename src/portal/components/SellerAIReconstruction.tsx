'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {apiErrorMessage} from '../api'
import {usePortal} from '../store'

type State='UNAVAILABLE'|'READY'|'REVIEW_REQUIRED'|'PENDING'|'IN_PROGRESS'|'SUCCEEDED'|'FAILED'|'CANCELED'|'IMPORTED'
type Props={id:string;owner:string;productRevision:string;modelRevision:string;onImported:()=>void;disabled:boolean}
async function photoData(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>1024*1024)throw Error('Choose JPEG, PNG or WebP files no larger than 1 MiB each.')
 return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('Photo unavailable.'));reader.onerror=()=>reject(Error('Photo unavailable.'));reader.readAsDataURL(file)})
}
export function SellerAIReconstruction({id,owner,productRevision,modelRevision,onImported,disabled}:Props){
 const path='/api/v1/marketplace/products/'+encodeURIComponent(id)+'/model/reconstruct'
 const [state,setState]=useState<State|null>(null),[files,setFiles]=useState<File[]>([]),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const epoch=useRef(0),lock=useRef(false),controller=useRef<AbortController|null>(null)
 const active=()=>usePortal.getState().user?.id===owner
 useEffect(()=>()=>{epoch.current++;controller.current?.abort();lock.current=false},[id,owner,productRevision,modelRevision])
 async function run(action:'status'|'start'|'import'){
  if(disabled||lock.current||!active())return
  if(action==='start'&&(state!=='READY'||!consent||!files.length))return
  if(action==='import'&&state!=='SUCCEEDED')return
  lock.current=true;setBusy(true);setError('')
  const revision=++epoch.current,abort=new AbortController();controller.current=abort
  const valid=()=>epoch.current===revision&&!abort.signal.aborted&&active()
  try{
   let body:string|undefined
   if(action==='start'){
    if(files.length>4||files.reduce((n,f)=>n+f.size,0)>2_800_000)throw Error('Choose up to four photos, totaling no more than 2.8 MB.')
    body=JSON.stringify({consent:true,images:await Promise.all(files.map(photoData))})
   }
   if(!valid())return
   const response=await fetch(path+(action==='status'?'?expectedUserId='+encodeURIComponent(owner):'?action='+action),{
    method:action==='status'?'GET':'POST',credentials:'same-origin',signal:abort.signal,
    headers:{Accept:'application/json','x-expected-user-id':owner,'x-expected-product-revision':productRevision,'x-expected-model-revision':modelRevision,...(body?{'Content-Type':'application/json'}:{})},body,
   })
   const data=await response.json().catch(()=>null)
   if(!valid())return
   if(!response.ok)throw Error(apiErrorMessage(response.status,data))
   if(!data||!['UNAVAILABLE','READY','REVIEW_REQUIRED','PENDING','IN_PROGRESS','SUCCEEDED','FAILED','CANCELED','IMPORTED'].includes(data.state))throw Error('Reconstruction status unavailable.')
   setState(data.state)
   if(action==='start'){setFiles([]);setConsent(false)}
   if(action==='import'){setFiles([]);setConsent(false);onImported()}
  }catch(e){if(valid()){
   if(action==='start'){setState('REVIEW_REQUIRED');setFiles([]);setConsent(false)}
   setError(e instanceof Error?e.message:'Reconstruction operation failed.')
  }}finally{if(epoch.current===revision){controller.current=null;lock.current=false;if(valid())setBusy(false)}}
 }
 return <section className="space-y-3 rounded-xl border bg-card p-3" aria-label="AI photo reconstruction">
  <h3 className="font-semibold">AI photo-to-3D pilot</h3>
  <p className="text-sm text-muted-foreground">Create an approximate low-poly shape from authorized photos. This pilot does not recreate product textures or dimensions; keep actual product photos and specifications. An administrator must approve a single generation attempt before the service can be used.</p>
  {state===null||state==='UNAVAILABLE'?<><p className="text-xs text-muted-foreground">{state==='UNAVAILABLE'?'No approved generation is currently available for this product. Manual GLB import is still available.':'Check whether this product has an approved generation.'}</p></>:null}
  {state==='READY'&&<>
   <label className="block text-sm font-medium">Product photos (front first, up to four)<input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="Product reconstruction photos" className="mt-1 block w-full min-w-0 rounded-lg border p-2" disabled={busy||disabled} onChange={e=>{setFiles(Array.from(e.target.files??[]));setConsent(false)}}/></label>
   <p className="text-xs text-muted-foreground">{files.length} selected. Use only photos of the product, with no people or personal information. Photos are resized and metadata is removed before being sent to Meshy.</p>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} disabled={busy||disabled} onChange={e=>setConsent(e.target.checked)}/>I have permission to use these photos and agree to send them to Meshy for this one approved generation. The output may invent unseen details.</label>
   <Button type="button" disabled={busy||disabled||!consent||files.length<1||files.length>4} onClick={()=>void run('start')}>Generate private 3D approximation</Button>
  </>}
  {state==='PENDING'||state==='IN_PROGRESS'?<p role="status" className="text-sm">Provider generation in progress. Refresh status when ready; do not submit another request.</p>:null}
  {state==='REVIEW_REQUIRED'&&<p role="alert" className="text-sm">The generation attempt may have been reserved or submitted. An administrator must reconcile its provider status; do not retry automatically.</p>}
  {state==='FAILED'||state==='CANCELED'?<p className="text-sm">Provider reports that generation did not succeed. A new administrator approval is required.</p>:null}
  {state==='SUCCEEDED'&&<><p className="text-sm">Provider model is ready. Import validates its size and geometry and saves it as a private AI-assisted draft. A replacement unpublishes the previous model.</p><Button type="button" disabled={busy||disabled} onClick={()=>void run('import')}>Validate and save private draft</Button></>}
  {state==='IMPORTED'&&<p role="status" className="text-sm">Private draft imported. Render and review it before publication.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  <Button type="button" variant="outline" disabled={busy||disabled} onClick={()=>void run('status')}>{busy?'Checking…':'Check generation status'}</Button>
 </section>
}
