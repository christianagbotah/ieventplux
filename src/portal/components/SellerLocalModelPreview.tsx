'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {usePortal} from '../store'
import {StaticProductViewer} from './StaticProductViewer'
import {decodeStaticViewerMesh} from '../lib/static-product-viewer'
import type {TexturedProductPacket} from '../../server/marketplace-embedded-textures'
import {decodeLocalProductTexture} from '../lib/local-product-texture'
import {GLB_MAX_BYTES} from '../../server/marketplace-glb-preflight'

export function SellerLocalModelPreview({name,owner,onSave,saving=false}:{name:string;owner:string;onSave?:(file:File)=>void;saving?:boolean}){
 const [selectedFile,setSelectedFile]=useState<File|null>(null)
 const [packet,setPacket]=useState<TexturedProductPacket|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const [fileName,setFileName]=useState(''),[revision,setRevision]=useState(0)
 const epoch=useRef(0)
 const active=()=>usePortal.getState().user?.id===owner
 useEffect(()=>()=>{epoch.current++},[owner])
 async function choose(file:File|null){
  const current=++epoch.current
  setPacket(null);setSelectedFile(null);setFileName('');setError('');setBusy(false);setRevision(current)
  if(!file||!active())return
  if(!/\.glb$/i.test(file.name)||file.size<28||file.size>GLB_MAX_BYTES){
   setError('Choose a GLB file no larger than 8 MB.');return
  }
  setBusy(true)
  try{
   const {prepareEmbeddedProductMesh}=await import('../../server/marketplace-embedded-textures')
   const bytes=new Uint8Array(await file.arrayBuffer())
   if(current!==epoch.current||!active())return
   const result=await prepareEmbeddedProductMesh(bytes,decodeLocalProductTexture)
   decodeStaticViewerMesh(result)
   if(current===epoch.current&&active()){
    setPacket(result);setSelectedFile(file);setFileName(file.name.slice(0,180))
   }
  }catch{
   if(current===epoch.current&&active())setError('This model cannot be previewed. Use a self-contained static GLB within the geometry and embedded PNG texture limits.')
  }finally{if(current===epoch.current&&active())setBusy(false)}
 }
 return <section className="space-y-3 rounded-xl border bg-card p-3" aria-label="Seller 3D model preview">
  <div><h3 className="font-semibold">3D model preview</h3><p className="text-sm text-muted-foreground">Inspect a model on this device before publishing. The file is not uploaded, saved or visible to buyers.</p></div>
  <label className="block space-y-1 text-sm font-medium">Choose a GLB model<Input type="file" accept=".glb,model/gltf-binary" aria-label="Choose local GLB model" disabled={saving} onChange={e=>{void choose(e.target.files?.[0]??null);e.target.value=''}}/></label>
  <p className="text-xs text-muted-foreground">Static geometry only · Up to 8 MB and 50,000 triangles · Up to two embedded opaque PNG textures; no external resources.</p>
  {busy&&<p role="status" className="text-sm">Validating model…</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {packet&&<><div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 break-all text-sm font-medium">{fileName}</p><Button type="button" variant="ghost" disabled={saving} onClick={()=>void choose(null)}>Remove preview</Button></div><StaticProductViewer key={revision} name={name} packet={packet}/>{onSave&&selectedFile&&<><Button type="button" disabled={saving||selectedFile.size>2*1024*1024} onClick={()=>{if(active())onSave(selectedFile)}}>{saving?"Saving…":"Save as private draft"}</Button><p className="text-xs text-muted-foreground">Saved models must be no larger than 2 MB. Saving a replacement removes the previous model from public view until you publish again.</p></>}</>}
 </section>
}
