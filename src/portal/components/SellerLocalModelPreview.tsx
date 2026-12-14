'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {usePortal} from '../store'
import {StaticProductViewer} from './StaticProductViewer'
import {decodeStaticViewerMesh} from '../lib/static-product-viewer'
import type {StaticProductMeshPacket} from '../../server/marketplace-glb-static-geometry'
import {GLB_MAX_BYTES} from '../../server/marketplace-glb-preflight'

export function SellerLocalModelPreview({name,owner}:{name:string;owner:string}){
 const [packet,setPacket]=useState<StaticProductMeshPacket|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const [fileName,setFileName]=useState(''),[revision,setRevision]=useState(0)
 const epoch=useRef(0)
 const active=()=>usePortal.getState().user?.id===owner
 useEffect(()=>()=>{epoch.current++},[owner])
 async function choose(file:File|null){
  const current=++epoch.current
  setPacket(null);setFileName('');setError('');setBusy(false);setRevision(current)
  if(!file||!active())return
  if(!/\.glb$/i.test(file.name)||file.size<28||file.size>GLB_MAX_BYTES){
   setError('Choose a GLB file no larger than 8 MB.');return
  }
  setBusy(true)
  try{
   const {prepareStaticProductMesh}=await import('../../server/marketplace-glb-static-geometry')
   const bytes=new Uint8Array(await file.arrayBuffer())
   if(current!==epoch.current||!active())return
   const result=prepareStaticProductMesh(bytes)
   decodeStaticViewerMesh(result)
   if(current===epoch.current&&active()){
    setPacket(result);setFileName(file.name.slice(0,180))
   }
  }catch{
   if(current===epoch.current&&active())setError('This model cannot be previewed. Use a self-contained, static, untextured GLB within the geometry limits.')
  }finally{if(current===epoch.current&&active())setBusy(false)}
 }
 return <section className="space-y-3 rounded-xl border bg-card p-3" aria-label="Seller 3D model preview">
  <div><h3 className="font-semibold">3D model preview</h3><p className="text-sm text-muted-foreground">Inspect a model on this device before publishing. The file is not uploaded, saved or visible to buyers.</p></div>
  <label className="block space-y-1 text-sm font-medium">Choose a GLB model<Input type="file" accept=".glb,model/gltf-binary" aria-label="Choose local GLB model" onChange={e=>{void choose(e.target.files?.[0]??null);e.target.value=''}}/></label>
  <p className="text-xs text-muted-foreground">Static geometry only · Up to 8 MB and 50,000 triangles · No external resources or textures.</p>
  {busy&&<p role="status" className="text-sm">Validating model…</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {packet&&<><div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 break-all text-sm font-medium">{fileName}</p><Button type="button" variant="ghost" onClick={()=>void choose(null)}>Remove preview</Button></div><StaticProductViewer key={revision} name={name} packet={packet}/></>}
 </section>
}
