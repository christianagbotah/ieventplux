'use client'
import {useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogFooter} from '@/components/ui/dialog'
import {Input} from '@/components/ui/input'
import {Textarea} from '@/components/ui/textarea'
import {api} from '../api'
import {usePortal} from '../store'
import {laptopSpecificationSuggestions,productPhotos} from '../../../mobile/src/lib/product-detail'
type Product={id:string;name:string;category:string;description:string;brand:string|null;images:string[];specifications:Record<string,string>;detailsRevision?:string}
export function EditProductDetails({product,slug,owner,onSaved}:{product:Product;slug:string;owner:string;onSaved:()=>void}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[name,setName]=useState(product.name),[category,setCategory]=useState(product.category),[brand,setBrand]=useState(product.brand??''),[description,setDescription]=useState(product.description),[images,setImages]=useState(productPhotos(product.images)),[specs,setSpecs]=useState(()=>Object.entries(product.specifications??{}).map(([field,value])=>({field,value})))
 const lock=useRef(false)
 const begin=()=>{setName(product.name);setCategory(product.category);setBrand(product.brand??'');setDescription(product.description);setImages(productPhotos(product.images));setSpecs(Object.entries(product.specifications??{}).map(([field,value])=>({field,value})));setError('');setOpen(true)}
 const current=()=>usePortal.getState().user?.id===owner
 async function upload(files:FileList|null){
  if(!files?.length||lock.current||!current())return
  if(files.length>10-images.length){setError('Select no more than the remaining image slots.');return}
  lock.current=true;setBusy(true);setError('')
  try{const added:string[]=[];for(const file of Array.from(files)){if(!current())throw Error('Account changed.');const form=new FormData();form.append('file',file);form.append('purpose','product');const result=await api.upload<{url:string}>('/marketplace/stores/'+encodeURIComponent(slug)+'/images',form);added.push(result.url)}if(current())setImages(old=>productPhotos([...old,...added]))}
  catch(e){setError(e instanceof Error?e.message:'Image upload failed.')}finally{lock.current=false;setBusy(false)}
 }
 async function save(){
  if(lock.current||!current()||!product.detailsRevision)return
  const fields:Record<string,string>=Object.create(null),seen=new Set<string>()
  for(const {field,value} of specs){const k=field.trim(),v=value.trim();if(!k&&!v)continue;if(!k||!v||seen.has(k.toLowerCase())){setError('Complete all specification fields with unique names.');return}seen.add(k.toLowerCase());fields[k]=v}
  lock.current=true;setBusy(true);setError('')
  try{await api.patch('/marketplace/products/'+encodeURIComponent(product.id)+'/details',{name,category,brand,description,images,specifications:fields,expectedUserId:owner,expectedRevision:product.detailsRevision});if(current()){setOpen(false);onSaved()}}
  catch(e){setError(e instanceof Error?e.message:'Unable to save product details.')}finally{lock.current=false;setBusy(false)}
 }
 const changeSpec=(i:number,key:'field'|'value',value:string)=>setSpecs(old=>old.map((row,index)=>index===i?{...row,[key]:value}:row))
 const cover=(index:number)=>setImages(old=>[old[index]!,...old.filter((_,i)=>i!==index)])
 if(!product.detailsRevision)return null
 return <><Button type="button" variant="outline" className="w-full min-h-11" onClick={begin}>Edit product details & photos</Button><Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v)}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Edit product details</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">Update the customer-facing description, specifications and gallery. Price, stock and publication remain unchanged.</p>
 <div className="space-y-3"><label className="block text-sm">Product name<Input value={name} maxLength={150} onChange={e=>setName(e.target.value)} disabled={busy}/></label><div className="grid gap-2 sm:grid-cols-2"><label className="block text-sm">Brand<Input value={brand} maxLength={100} onChange={e=>setBrand(e.target.value)} disabled={busy}/></label><label className="block text-sm">Category<Input value={category} maxLength={90} onChange={e=>setCategory(e.target.value)} disabled={busy}/></label></div><label className="block text-sm">Full product description<Textarea rows={5} value={description} maxLength={8000} onChange={e=>setDescription(e.target.value)} disabled={busy}/></label>
 <section className="space-y-2"><h3 className="font-semibold">Product gallery</h3><p className="text-xs text-muted-foreground">{images.length}/10 images. Add genuine front, side, rear and close-up photos.</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{images.map((url,i)=><div key={url} className="min-w-0 rounded-lg border p-2"><img src={url} alt={'Product photo '+(i+1)} className="aspect-square w-full rounded object-contain"/><Button type="button" variant="ghost" size="sm" disabled={busy||i===0} onClick={()=>cover(i)}>{i===0?'Cover':'Make cover'}</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>setImages(old=>old.filter((_,j)=>j!==i))}>Remove</Button></div>)}</div><Input aria-label="Upload product photos" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||images.length>=10} onChange={e=>{void upload(e.target.files);e.target.value=''}}/></section>
 <section className="space-y-2"><h3 className="font-semibold">Product specifications</h3>{/laptop|computer|notebook/i.test(name+' '+category)&&<div className="flex flex-wrap gap-1">{laptopSpecificationSuggestions.filter(k=>!specs.some(s=>s.field.toLowerCase()===k.toLowerCase())).map(k=><Button key={k} type="button" variant="outline" size="sm" disabled={busy||specs.length>=30} onClick={()=>setSpecs(old=>[...old,{field:k,value:''}])}>{k}</Button>)}</div>}{specs.map((row,i)=><div key={i} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_1fr_auto]"><Input aria-label={'Specification name '+(i+1)} value={row.field} maxLength={70} onChange={e=>changeSpec(i,'field',e.target.value)} disabled={busy}/><Input aria-label={'Specification value '+(i+1)} value={row.value} maxLength={300} onChange={e=>changeSpec(i,'value',e.target.value)} disabled={busy}/><Button type="button" variant="ghost" disabled={busy} onClick={()=>setSpecs(old=>old.filter((_,j)=>j!==i))}>Remove</Button></div>)}<Button type="button" variant="outline" disabled={busy||specs.length>=30} onClick={()=>setSpecs(old=>[...old,{field:'',value:''}])}>Add specification</Button></section></div>
 {error&&<p role="alert" className="break-words text-sm text-destructive">{error}</p>}<DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button><Button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save product details'}</Button></DialogFooter></DialogContent></Dialog></>
}
