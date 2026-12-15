'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api,apiErrorMessage} from '../api'
import {usePortal} from '../store'
import {SellerLocalModelPreview} from './SellerLocalModelPreview'
import {SellerAIReconstruction} from './SellerAIReconstruction'
import {StaticProductViewer} from './StaticProductViewer'
type Model={revision:string;status:'DRAFT'|'PUBLISHED';byteSize:number;updatedAt:string;origin?:'UNDECLARED'|'SELLER_SUPPLIED'|'AI_ASSISTED'}
type Response={model:Model|null;packet?:unknown}
type Props={id:string;name:string;owner?:string;productRevision?:string;canPublish?:boolean;removalOnly?:boolean}
function ModelContent({id,name,owner,productRevision,canPublish,removalOnly}:Props){
 const path='/marketplace/products/'+encodeURIComponent(id)+'/model'
 const viewPath=path+(owner?(removalOnly?'?view=cleanup&expectedUserId='+encodeURIComponent(owner):''):'?view=public')
 const account=usePortal(state=>state.user?.id??null)
 const [model,setModel]=useState<Model|null>(null),[loaded,setLoaded]=useState(false)
 const [packet,setPacket]=useState<unknown>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmRemove,setConfirmRemove]=useState(false)
 const [savedGeneration,setSavedGeneration]=useState(0)
 const [reviewedRevision,setReviewedRevision]=useState<string|null>(null)
 const [renderedRevision,setRenderedRevision]=useState<string|null>(null)
 const onPreviewAvailability=useCallback((ready:boolean)=>{
  setRenderedRevision(ready?model?.revision??null:null)
  if(!ready)setReviewedRevision(null)
 },[model?.revision])
 const lock=useRef(false),epoch=useRef(0),controller=useRef<AbortController|null>(null)
 const active=useCallback(()=> (usePortal.getState().user?.id??null)===account&&(!owner||account===owner),[account,owner])
 const run=useCallback(async(action:(signal:AbortSignal,valid:()=>boolean)=>Promise<void>)=>{
  if(lock.current||!active())return
  const request=++epoch.current,abort=new AbortController()
  controller.current=abort;lock.current=true;setBusy(true);setError('')
  const valid=()=>request===epoch.current&&!abort.signal.aborted&&active()
  try{await action(abort.signal,valid)}
  catch(e){if(valid())setError(e instanceof Error?e.message:'Model operation failed.')}
  finally{if(request===epoch.current){lock.current=false;controller.current=null;if(valid())setBusy(false)}}
 },[active])
 const reload=useCallback(()=>run(async(signal,valid)=>{
  setPacket(null);setReviewedRevision(null);setLoaded(false);setConfirmRemove(false)
  const response=await api.get<Response>(viewPath,{signal})
  if(valid()){setModel(owner||response.model?.status==='PUBLISHED'?response.model:null);setLoaded(true)}
 }),[viewPath,run,owner])
 useEffect(()=>{
  void reload()
  return ()=>{epoch.current++;controller.current?.abort();controller.current=null;lock.current=false}
 },[reload])
 const preview=()=>run(async(signal,valid)=>{
  const response=await api.get<Response>(viewPath+(owner?'?':'&')+'preview=1',{signal})
  if(!valid())return
  const visible=owner||response.model?.status==='PUBLISHED'?response.model:null
  setModel(visible);setReviewedRevision(null)
  if(!visible||!response.packet){setPacket(null);setError('This model is no longer available. Use the product photos.');return}
  setPacket(response.packet)
 })
 const mutate=(method:'POST'|'PATCH'|'DELETE',file?:File,published?:boolean,origin?:'SELLER_SUPPLIED'|'AI_ASSISTED')=>run(async(signal,valid)=>{
  if(!owner||!productRevision||!loaded||!active()||(removalOnly&&method!=='DELETE'))return
  const headers:Record<string,string>={'x-expected-user-id':owner,'x-expected-product-revision':productRevision,'x-expected-model-revision':model?.revision??'none',Accept:'application/json'}
  let body:BodyInit|undefined
  if(method==='POST'){if(!file||file.size>2*1024*1024)throw Error('Choose a GLB file no larger than 2 MB.');if(!origin)throw Error('Choose the model origin.');headers['x-model-origin']=origin;headers['Content-Type']='model/gltf-binary';body=file}
  if(method==='PATCH'){if(!model||typeof published!=='boolean')return;headers['Content-Type']='application/json';body=JSON.stringify({expectedUserId:owner,expectedProductRevision:productRevision,expectedModelRevision:model.revision,published,reviewedApproximation:reviewedRevision===model.revision&&renderedRevision===model.revision})}
  if(method==='DELETE'&&!model)return
  const response=await fetch('/api/v1'+path,{method,headers,body,credentials:'same-origin',signal})
  const result=await response.json().catch(()=>null)
  if(!response.ok){
   if(valid()&&response.status===409){setLoaded(false);setPacket(null)}
   throw Error(apiErrorMessage(response.status,result))
  }
  if(valid()){setModel(result.model);setPacket(null);setReviewedRevision(null);setConfirmRemove(false);setLoaded(true);if(method==='POST')setSavedGeneration(n=>n+1)}
 })
 // Buyer view never mounts a viewer or fetches geometry for a missing model.
 if(!owner&&!model)return null
 return <section className="space-y-3 rounded-xl border bg-card p-3" aria-label={owner?'Manage saved 3D model':'Product 3D model'}>
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{owner?'Saved 3D model':'Explore in 3D'}</h3>{owner&&loaded&&<span className="rounded-full bg-muted px-2 py-1 text-xs">{removalOnly&&model?'Inactive listing · Saved model':model?.status==='PUBLISHED'?'Published':model?'Private draft':'No saved model'}</span>}</div>
  {error&&<div role="alert" className="space-y-2 text-sm text-destructive"><p>{error}</p><Button type="button" variant="outline" disabled={busy} onClick={()=>void reload()}>Refresh model status</Button></div>}
  {busy&&<p role="status" className="text-sm text-muted-foreground">Processing model…</p>}
  {removalOnly&&<p className="text-sm text-muted-foreground">This listing is inactive. You can remove its saved model to free a model slot. Previewing, replacing and publishing are unavailable.</p>}
  {model&&<div className="space-y-2">
   {model.origin==='AI_ASSISTED'?<p className="rounded-lg border p-2 text-sm">AI-assisted approximation · Compare with actual product photos; unseen details may differ.</p>:<p className="text-xs text-muted-foreground">{model.origin==='SELLER_SUPPLIED'?'Seller-declared model origin · Appearance not independently verified.':'Model origin not declared · Refer to actual product photos.'}</p>}
   {!removalOnly&&(packet!==null?<StaticProductViewer key={model.revision} packet={packet} name={name} initialOpen onAvailabilityChange={onPreviewAvailability} onClose={()=>{setPacket(null);setReviewedRevision(null);setRenderedRevision(null)}}/>:<Button type="button" variant="outline" disabled={busy} onClick={()=>void preview()}>View 3D model</Button>)}
   {owner&&!removalOnly&&loaded&&model.status==='DRAFT'&&model.origin==='AI_ASSISTED'&&<div className="space-y-2 rounded-lg border p-2"><p className="text-xs text-muted-foreground">Open the saved model and compare it to actual product photos before confirming.</p>{packet!==null&&renderedRevision===model.revision&&<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={reviewedRevision===model.revision} disabled={busy} onChange={e=>setReviewedRevision(e.target.checked?model.revision:null)}/>I reviewed this exact approximation and have permission to publish it.</label>}</div>}
   {owner&&loaded&&<div className="flex flex-wrap gap-2">
    {!removalOnly&&(model.status==='DRAFT'?<Button type="button" disabled={busy||!canPublish||(model.origin==='AI_ASSISTED'&&(reviewedRevision!==model.revision||renderedRevision!==model.revision))} onClick={()=>void mutate('PATCH',undefined,true)}>Publish 3D model</Button>:<Button type="button" variant="outline" disabled={busy} onClick={()=>void mutate('PATCH',undefined,false)}>Unpublish model</Button>)}
    <Button type="button" variant="outline" disabled={busy} onClick={()=>setConfirmRemove(true)}>Remove saved model</Button>
   </div>}
   {owner&&!removalOnly&&model.status==='DRAFT'&&!canPublish&&<p className="text-xs text-muted-foreground">Publish your product and store and verify your account before publishing its model.</p>}
   {owner&&confirmRemove&&<div role="group" aria-label="Confirm model removal" className="space-y-2 rounded-lg border p-3"><p className="text-sm">Remove this saved 3D model? Product details and photos will stay unchanged.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setConfirmRemove(false)}>Cancel</Button><Button type="button" variant="destructive" disabled={busy||!loaded} onClick={()=>void mutate('DELETE')}>Confirm remove model</Button></div></div>}
  </div>}
  {owner&&!removalOnly&&loaded&&productRevision&&<SellerAIReconstruction key={JSON.stringify([id,owner,productRevision,model?.revision??'none'])} id={id} owner={owner} productRevision={productRevision} modelRevision={model?.revision??'none'} disabled={busy} onImported={()=>void reload()}/>}
  {owner&&!removalOnly&&loaded&&productRevision&&<SellerLocalModelPreview key={savedGeneration} name={name} owner={owner} saving={busy} onSave={(file,origin)=>void mutate('POST',file,undefined,origin)}/>}
 </section>
}
export function MarketplaceModelPanel(props:Props){
 const [expanded,setExpanded]=useState(false)
 const account=usePortal(state=>state.user?.id??null)
 if(!props.owner)return <ModelContent key={JSON.stringify([props.id,account,props.removalOnly??false])} {...props}/>
 return <div className="space-y-2"><Button type="button" variant="outline" className="w-full" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Close model tools':'Manage 3D model'}</Button>{expanded&&account===props.owner&&<ModelContent key={JSON.stringify([props.id,account,props.removalOnly??false])} {...props}/>}</div>
}
