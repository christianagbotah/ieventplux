'use client'
import {cataloguePrice} from '@/lib/catalogue-price'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, BadgeCheck, Box, Camera, Pencil, CheckCircle2, Globe, Loader2, Package, Plus, ShieldAlert, Store, ShoppingCart } from 'lucide-react'
import { StoreLocationFields,emptyStoreLocation,locationPayload } from '../components/StoreLocationFields'
import { SubmissionFeedback } from '@/components/ui/submission-feedback'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { useConfirm } from '@/components/ui/confirm-dialog-provider'
import { useToast } from '@/hooks/use-toast'
import { api, ApiClientError } from '../api'
import { navigate } from '../router'
import {isEmailVerificationRequired,shopVerificationHref} from '../lib/shop-verification'
import {basketSelection,canAddBasketUnit,type StoreQuote} from '../lib/marketplace-basket'
import { usePortal } from '../store'
import {useShopBasket,useShopCart,countCart} from '../lib/shop-cart'
import {ProductGallery} from '../components/ProductGallery'
import {EditProductDetails} from '../components/EditProductDetails'
import {MarketplaceModelPanel} from '../components/MarketplaceModelPanel'
import {productSpecifications} from '../../../mobile/src/lib/product-detail'
import {purchaseRequestBody,purchaseRequestFingerprint,type PurchaseRequestResponse} from '../lib/marketplace-requests'
import { MARKETPLACE_CATEGORIES } from '@/lib/marketplace-options'
import { MarketplaceSelect } from '../components/MarketplaceSelect'
import {MarketplaceRequests} from '../components/MarketplaceRequests'
import {MarketplacePaymentSettings} from '../components/MarketplacePaymentSettings'

type Variant = {id:string;sku:string;title:string;priceMinor:number;available:number;currency:string;stockOnHand?:number;reserved?:number;active:boolean}
type Product = {detailsRevision?:string;id:string;slug:string;name:string;shortDesc:string|null;description:string;brand:string|null;category:string;productKind:string;specifications:Record<string,string>;images:string[];status:string;variants:Variant[]}
type Shop = {id:string;slug:string;name:string;tagline:string|null;description:string|null;category:string;status:string;verificationState:string;logoUrl:string|null;coverUrl:string|null;website:string|null;country:string;region?:string|null;city:string|null;currency:string;gpsAddress?:string|null;latitude?:number|null;longitude?:number|null}
type Detail = {store:Shop;products:Product[];canManage:boolean;checkoutEnabled:false}
const price=(v:number)=>'₵'+(v/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})
function toMinor(raw:string){
 const match=/^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(raw.trim())
 if(!match)throw new Error('Prices must be positive Ghana cedi amounts with at most two decimal places.')
 const amount=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0')||0)
 if(amount<=0||amount>100000000)throw new Error('Variant price is out of range.')
 return amount
}

export default function MarketplaceStorefront({slug,initialCartOpen=false,productId}:{slug:string;initialCartOpen?:boolean;productId?:string}) {
 const {user,booted}=usePortal()
 const {toast}=useToast()
 const confirm=useConfirm()
 const [data,setData]=useState<Detail|null>(null)
 const [catalogueQuery,setCatalogueQuery]=useState(''),[catalogueCategory,setCatalogueCategory]=useState('')
 useEffect(()=>{setCatalogueQuery('');setCatalogueCategory('')},[slug])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [publicationError,setPublicationError]=useState('')
 const [publicationVerification,setPublicationVerification]=useState(false)
 const [publicationAttempt,setPublicationAttempt]=useState(0)
 const [branding,setBranding]=useState<'logo'|'cover'|null>(null)
 const [brandError,setBrandError]=useState('')
 const [brandAttempt,setBrandAttempt]=useState(0)
 const [formError,setFormError]=useState('')
 const [formAttempt,setFormAttempt]=useState(0)
 function reportFormError(title:string,e:unknown,fallback:string){const message=e instanceof Error?e.message:fallback;setFormError(message);setFormAttempt(n=>n+1);toast({title,description:message,variant:'destructive',duration:10000})}
 const [locationOpen,setLocationOpen]=useState(false)
 const [location,setLocation]=useState(emptyStoreLocation)
 const [locationError,setLocationError]=useState('')
 const [locationAttempt,setLocationAttempt]=useState(0)
 const logoInput=useRef<HTMLInputElement>(null)
 const coverInput=useRef<HTMLInputElement>(null)
 const [productOpen,setProductOpen]=useState(false)
 const [name,setName]=useState('')
 const [category,setCategory]=useState('')
 const [description,setDescription]=useState('')
 const [brand,setBrand]=useState('')
 const [specs,setSpecs]=useState<{field:string;value:string}[]>([])
 const [images,setImages]=useState<string[]>([])
 const [uploading,setUploading]=useState(false)
 const [productKind,setProductKind]=useState<'GOODS'|'SERVICE'|'DIGITAL'>('GOODS')
 const [variantLines,setVariantLines]=useState([{title:'Standard',sku:'',price:''}])
 const [priceVariant,setPriceVariant]=useState<Variant|null>(null)
 const [newPrice,setNewPrice]=useState('')
 const [stockVariant,setStockVariant]=useState<Variant|null>(null)
 const [delta,setDelta]=useState('10')
 const [reason,setReason]=useState('New stock received from supplier')
 const scope=booted?(user?'user:'+user.id:'guest'):''
 const [basket,setBasket]=useShopBasket(scope,slug)
 const allCarts=useShopCart(scope),totalCartCount=countCart(allCarts),otherCarts=Object.entries(allCarts).filter(([key])=>key!==slug)
 const [cartOpen,setCartOpen]=useState(initialCartOpen)
 const [submitted,setSubmitted]=useState('')
 const requestsRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(data&&new URLSearchParams(window.location.hash.split('?')[1]??'').get('requests')==='1')requestsRef.current?.scrollIntoView({block:'start'})},[data])
 const [submitting,setSubmitting]=useState(false)
 const submitLock=useRef(false)
 const retries=useRef(new Map<string,string>())
 useEffect(()=>{if(initialCartOpen)setCartOpen(true)},[initialCartOpen])
 const [quote,setQuote]=useState<StoreQuote|null>(null)
 const [quoteLoading,setQuoteLoading]=useState(false)
 const [quoteError,setQuoteError]=useState('')
 const quoteEpoch=useRef(0)
 const catalogueEpoch=useRef(0)
 const lines=basketSelection(basket)
 const cartCount=lines.reduce((n,line)=>n+line.quantity,0)
 const openCart=()=>{setCartOpen(true);setSubmitted('')}
 const estimate=lines.reduce((sum,line)=>{const v=data?.products.flatMap(p=>p.variants).find(v=>v.id===line.variantId);return sum+(v?.priceMinor??0)*line.quantity},0)
 const selectionKey=JSON.stringify(lines)
 useEffect(()=>{quoteEpoch.current++;setQuote(null);setQuoteError('');setQuoteLoading(false)},[scope,slug,selectionKey])
 const checkoutLocked=submitting||quoteLoading||loading||!scope
 const unavailableLines=lines.filter(line=>!data?.products.some(p=>p.variants.some(v=>v.id===line.variantId&&v.available>=line.quantity)))
 const selectQty=(variantId:string,next:number,available:number)=>{
   if(!Number.isSafeInteger(next)||next<0||next>20||checkoutLocked||((basket[variantId]??0)<next&&next>available))return
   setBasket(prev=>{if(next>(prev[variantId]??0)&&!canAddBasketUnit(prev,variantId,available))return prev;const output={...prev};if(next===0)delete output[variantId];else output[variantId]=next;return output})
   quoteEpoch.current++;setQuote(null);setQuoteError('')
 }
 function addToCart(variant:Variant){
   if(checkoutLocked||!variant.active||!canAddBasketUnit(basket,variant.id,variant.available))return
   const added=setBasket(prev=>canAddBasketUnit(prev,variant.id,variant.available)?{...prev,[variant.id]:(prev[variant.id]??0)+1}:prev)
   if(!added){toast({title:'Cart not updated',description:'Check your available basket capacity and browser storage, then retry.'});return}
   setSubmitted('');quoteEpoch.current++;setQuote(null);setQuoteError('')
   const product=data?.products.find(p=>p.variants.some(v=>v.id===variant.id))
   toast({title:'Added to cart',description:(product?.name??variant.title)+' · '+price(variant.priceMinor)})
 }
 async function reviewBasket(){
   if(!lines.length||unavailableLines.length||checkoutLocked)return
   const request=++quoteEpoch.current
   setQuoteLoading(true);setQuoteError('');setQuote(null)
   try{
     const result=await api.post<StoreQuote>('/marketplace/stores/'+encodeURIComponent(slug)+'/quote',{items:lines})
     if(result.checkoutEnabled!==false||result.inventoryReserved!==false)throw new Error('The basket could not be safely reviewed.')
     if(request===quoteEpoch.current)setQuote(result)
   }catch(e){if(request===quoteEpoch.current)setQuoteError(e instanceof Error?e.message:'Current prices could not be verified. Refresh and try again.')}
   finally{if(request===quoteEpoch.current)setQuoteLoading(false)}
 }
 async function submitCheckout(){
   if(!user||!quote||!lines.length||checkoutLocked||submitLock.current)return
   if(JSON.stringify(quote.items.map(i=>({variantId:i.variantId,quantity:i.quantity})).sort((a,b)=>a.variantId.localeCompare(b.variantId)))!==selectionKey)return
   submitLock.current=true;setSubmitting(true);setQuoteError('')
   const fingerprint=purchaseRequestFingerprint(quote)
   if(!retries.current.has(fingerprint))retries.current.set(fingerprint,crypto.randomUUID())
   try{
     const result=await api.post<PurchaseRequestResponse>('/marketplace/stores/'+encodeURIComponent(slug)+'/requests?expectedUserId='+encodeURIComponent(user.id),purchaseRequestBody(quote,retries.current.get(fingerprint)!))
     if(result.checkoutEnabled!==false||result.inventoryReserved!==false)throw new Error('Unexpected purchase request response.')
     if(usePortal.getState().user?.id!==user.id)return
     retries.current.delete(fingerprint)
     setBasket(prev=>{const next={...prev};for(const item of quote.items){if((next[item.variantId]??0)<=item.quantity)delete next[item.variantId];else next[item.variantId]-=item.quantity}return next})
     setQuote(null);setSubmitted(result.request.id)
     toast({title:'Purchase request submitted',description:'Awaiting seller confirmation. No payment collected.'})
     window.dispatchEvent(new Event('ievx:marketplace-changed'))
   }catch(e){setQuoteError(e instanceof Error?e.message:'Could not submit the request. Please retry.')}
   finally{submitLock.current=false;setSubmitting(false)}
 }
 const load=useCallback(async()=>{
   const request=++catalogueEpoch.current
   quoteEpoch.current++;setQuote(null);setQuoteError('');setQuoteLoading(false)
   setLoading(true)
   try {
     const result=await api.get<Detail>('/marketplace/stores/'+encodeURIComponent(slug))
     if(request===catalogueEpoch.current){setData(result);setError('')}
   }catch(e){
     if(request===catalogueEpoch.current){setData(null);setError(e instanceof ApiClientError?e.message:'Store could not be loaded.')}
   }finally{if(request===catalogueEpoch.current)setLoading(false)}
 },[slug])
 useEffect(()=>{setData(null);setQuote(null);setQuoteError('');setSubmitted('');void load();return()=>{quoteEpoch.current++;catalogueEpoch.current++}},[load,user?.id])

 async function setStoreStatus(status:'DRAFT'|'ACTIVE'){
   if(!data||busy)return
   setPublicationError('');setPublicationVerification(false)
   const approved=await confirm({
     title:status==='ACTIVE'?'Publish your storefront?':'Unpublish this storefront?',
     description:status==='ACTIVE'
       ?'Your store and published products will be publicly discoverable. Orders and payments are not yet enabled in this marketplace module.'
       :'Your store will disappear from public discovery until you publish again.',
     confirmLabel:status==='ACTIVE'?'Publish store':'Unpublish store',
   })
   if(!approved)return
   setBusy(true)
   try{
     await api.patch('/marketplace/stores/'+encodeURIComponent(slug),{status})
     await load()
     toast({title:status==='ACTIVE'?'Store published':'Store hidden from public discovery'})
   }catch(e){
     const message=e instanceof ApiClientError?e.message:'Try again.'
     setPublicationError(message);setPublicationVerification(isEmailVerificationRequired(e));setPublicationAttempt(n=>n+1)
     toast({title:'Unable to change store status',description:message,variant:'destructive'})
   }finally{setBusy(false)}
 }

 async function saveLocation(){
   if(busy||!data?.canManage)return
   setBusy(true);setLocationError('')
   try{
     await api.patch('/marketplace/stores/'+encodeURIComponent(slug),locationPayload(location))
     setLocationOpen(false);await load();toast({title:'Store location saved'})
   }catch(e){const message=e instanceof Error?e.message:'Location could not be saved.';setLocationError(message);setLocationAttempt(n=>n+1);toast({title:'Location not saved',description:message,variant:'destructive',duration:10000})}
   finally{setBusy(false)}
 }
 async function uploadBrand(file:File|undefined,purpose:'logo'|'cover'){
   if(!file||!data?.canManage||branding||busy)return
   setBranding(purpose);setBrandError('')
   try{
     const form=new FormData();form.append('file',file);form.append('purpose',purpose)
     const result=await api.upload<{url:string}>('/marketplace/stores/'+encodeURIComponent(slug)+'/images',form)
     setData(current=>current&&current.store.slug===slug?{...current,store:{...current.store,[purpose==='logo'?'logoUrl':'coverUrl']:result.url}}:current)
     toast({title:purpose==='logo'?'Store logo updated':'Store banner updated'})
   }catch(e){const message=e instanceof Error?e.message:'Image could not be uploaded.';setBrandError(message);setBrandAttempt(n=>n+1);toast({title:'Image not updated',description:message,variant:'destructive',duration:10000})}
   finally{setBranding(null)}
 }
 async function uploadImages(files:FileList|null,featured:boolean){
   if(!files?.length||uploading||busy)return
   setUploading(true);setFormError('')
   try{
     const limit=featured?1:Math.max(0,10-images.length)
     if(files.length>limit)throw new Error('Choose no more than the remaining image slots (10 total).')
     const uploaded:string[]=[]
     for(const file of Array.from(files)){const form=new FormData();form.append('file',file);const result=await api.upload<{url:string}>('/marketplace/stores/'+encodeURIComponent(slug)+'/images',form);uploaded.push(result.url)}
     setImages(prev=>featured?[uploaded[0],...prev.slice(1)]:[...prev,...uploaded]);toast({title:'Images uploaded'})
   }catch(e){reportFormError('Image upload failed',e,'Try a JPG, PNG or WebP image.')}finally{setUploading(false)}
 }
 async function submitProduct(){
   if(!data||busy||uploading)return
   setBusy(true);setFormError('')
   try{
     const variants=variantLines.map((line,i)=>({title:line.title.trim(),sku:line.sku.trim()||('SKU-'+crypto.randomUUID().slice(0,8).toUpperCase()+'-'+(i+1)),priceMinor:toMinor(line.price),optionValues:{}}))
     const specifications:Record<string,string>={}
     for(const {field,value} of specs){if(!field.trim()&&!value.trim())continue;if(!field.trim()||!value.trim())throw new Error('Complete both specification fields.');if(Object.hasOwn(specifications,field.trim()))throw new Error('Each specification name must be unique.');specifications[field.trim()]=value.trim()}
     const productSlug=name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
       .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60).replace(/-$/,'')
     await api.post('/marketplace/stores/'+encodeURIComponent(slug)+'/products',{
       name,slug:productSlug,shortDesc:description.slice(0,180),description,
       brand,category,productKind,
       specifications,images,
       variants,
     })
     await load()
     setProductOpen(false)
     setName('');setDescription('');setSpecs([]);setImages([]);setBrand('');setProductKind('GOODS');setVariantLines([{title:'Standard',sku:'',price:''}])
     toast({title:'Product draft created',description:'Receive stock and publish the product when ready.'})
   }catch(e){
     reportFormError('Could not create product',e,'Check the form.')
   }finally{setBusy(false)}
 }

 async function publishProduct(product:Product,status:'ACTIVE'|'ARCHIVED'){
   if(busy)return
   const approved=await confirm({
     title:status==='ACTIVE'?'Publish this product?':'Archive this product?',
     description:status==='ACTIVE'?'Customers will see its product details, prices and available stock. Checkout stays disabled.':'It will be hidden from shoppers. This operation cannot be reversed from the current seller portal.',
     confirmLabel:status==='ACTIVE'?'Publish product':'Archive product',
     tone:status==='ARCHIVED'?'danger':'normal',
   })
   if(!approved)return
   setBusy(true)
   try{
     await api.patch('/marketplace/products/'+product.id,{status})
     await load()
     toast({title:status==='ACTIVE'?'Product published':'Product archived'})
   }catch(e){
     toast({title:'Unable to update product',description:e instanceof ApiClientError?e.message:'Try again.',variant:'destructive'})
   }finally{setBusy(false)}
 }

 async function savePrice(){
   if(!priceVariant||busy)return
   setBusy(true);setFormError('')
   try{
     await api.patch('/marketplace/variants/'+encodeURIComponent(priceVariant.id)+'/price',{priceMinor:toMinor(newPrice),expectedPriceMinor:priceVariant.priceMinor})
     setPriceVariant(null)
     await load()
     toast({title:'Product price updated'})
   }catch(e){reportFormError('Price not updated',e,'Try again.')}
   finally{setBusy(false)}
 }

 async function adjustStock(){
   if(!stockVariant||busy)return
   const amount=Number(delta)
   if(!Number.isSafeInteger(amount)||amount===0){
     reportFormError('Invalid stock quantity',new Error('Enter a nonzero whole-number stock change.'),'Check quantity.')
     return
   }
   const approved=await confirm({
     title:'Confirm inventory adjustment?',
     description:'Change stock for '+stockVariant.sku+' by '+amount+' units. The adjustment is recorded in the permanent stock history.',
     confirmLabel:'Record stock movement',tone:amount<0?'danger':'normal',
   })
   if(!approved)return
   setBusy(true)
   try{
     await api.post('/marketplace/variants/'+stockVariant.id+'/stock',{
       delta:amount,reason,requestKey:crypto.randomUUID().replace(/-/g,''),
     })
     await load()
     setStockVariant(null)
     toast({title:'Stock movement recorded',description:'Available inventory has been recalculated.'})
   }catch(e){
     reportFormError('Stock was not changed',e,'Try again.')
   }finally{setBusy(false)}
 }

 if(loading&&!data)return <div className="mx-auto max-w-6xl px-4 py-16"><Loader2 className="mx-auto size-8 animate-spin text-primary"/><p className="mt-3 text-center text-muted-foreground">Loading storefront…</p></div>
 if(!data)return <div className="mx-auto max-w-xl px-4 py-24 text-center">
  <ShieldAlert className="mx-auto size-12 text-muted-foreground"/><h1 className="mt-3 text-xl font-bold">Store unavailable</h1>
  <p className="mt-2 text-sm text-muted-foreground">{error||'This store may be private or unavailable.'}</p>
  <Button className="mt-5" onClick={()=>navigate('/shop')}>Return to marketplace</Button>
 </div>
 const catalogueCategories=Array.from(new Set(data.products.filter(p=>p.status==='ACTIVE').map(p=>p.category).filter(Boolean))).sort()
 const query=catalogueQuery.trim().toLocaleLowerCase()
 const shownProducts=data.products.filter(p=>productId?p.id===productId&&p.status==='ACTIVE':data.canManage||p.status==='ACTIVE'&&(!catalogueCategory||p.category===catalogueCategory)&&(!query||[p.name,p.category,p.shortDesc].some(v=>v?.toLocaleLowerCase().includes(query))))
 return <div className="space-y-0 px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
  <div className={"relative overflow-hidden rounded-xl bg-gradient-to-br from-emerald-950 via-emerald-800 to-slate-900 "+(data.canManage?"h-28 sm:h-52 md:h-[19.5rem]":"h-24 sm:h-36 md:h-[13.5rem]")}>
    {data.store.coverUrl&&<img src={data.store.coverUrl} alt="" className="h-full w-full object-cover"/>}
    {data.canManage&&data.store.status!=='SUSPENDED'&&<><input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>{void uploadBrand(e.target.files?.[0],'cover');e.target.value=''}}/><Button type="button" variant="secondary" size="sm" className="absolute right-3 top-3 min-h-11 gap-1 shadow" disabled={!!branding||busy} onClick={()=>coverInput.current?.click()}>{branding==='cover'?<Loader2 className="size-4 animate-spin"/>:<Camera className="size-4"/>} Edit banner</Button></>}
    <button type="button" onClick={()=>navigate('/shop')} className="absolute left-3 top-3 flex min-h-11 items-center gap-1.5 rounded-full bg-black/45 px-3 py-2 text-sm font-semibold text-white backdrop-blur-sm"><ArrowLeft className="size-4"/>Marketplace</button>
  </div>
  <div className="space-y-3 px-1 sm:space-y-5">
    <div className="relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 pt-3 sm:gap-4 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="relative -mt-9 w-fit">{data.store.logoUrl?<img src={data.store.logoUrl} alt="" className="size-20 rounded-2xl border-4 border-background bg-white object-contain shadow-xl"/>:
        <div className="grid size-20 place-items-center rounded-2xl border-4 border-background bg-primary text-white shadow-xl"><Store className="size-8"/></div>}
      {data.canManage&&data.store.status!=='SUSPENDED'&&<><input ref={logoInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>{void uploadBrand(e.target.files?.[0],'logo');e.target.value=''}}/><button type="button" aria-label="Edit store logo" title="Edit logo" className="absolute -bottom-1 -right-1 grid size-11 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow" disabled={!!branding||busy} onClick={()=>logoInput.current?.click()}>{branding==='logo'?<Loader2 className="size-4 animate-spin"/>:<Pencil className="size-4"/>}</button></>}</div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-xl font-bold sm:text-2xl">{data.store.name}</h1>
          {data.store.verificationState==='VERIFIED'&&<Badge variant="secondary" className="gap-1"><BadgeCheck className="size-3"/>Verified</Badge>}
          {data.canManage&&<Badge variant="outline">{data.store.status}</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{data.store.tagline||data.store.category}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Globe className="size-3.5"/>{[data.store.city,data.store.region,data.store.country==='GH'?'Ghana':data.store.country].filter(Boolean).join(', ')} <span>·</span> {data.store.category}</p>
      </div>
      {data.canManage&&<div className="col-span-2 flex flex-wrap items-center gap-2 lg:col-span-1 lg:justify-end">
        <Button size="sm" className="min-h-11" variant="outline" onClick={()=>navigate('/seller')}>Seller studio</Button>
        <Button size="sm" className="min-h-11" variant="outline" disabled={busy||data.store.status==='SUSPENDED'} onClick={()=>{setLocation({gpsAddress:data.store.gpsAddress??'',latitude:data.store.latitude?.toString()??'',longitude:data.store.longitude?.toString()??''});setLocationError('');setLocationOpen(true)}}>Edit location</Button>
        <Button size="sm" className="min-h-11" disabled={busy} onClick={()=>void setStoreStatus(data.store.status==='ACTIVE'?'DRAFT':'ACTIVE')}>
          {data.store.status==='ACTIVE'?'Unpublish store':'Publish store'}
        </Button>
      </div>}
    </div>
    {data.canManage&&<SubmissionFeedback message={publicationError} attempt={publicationAttempt} action={publicationVerification&&<a className="inline-flex min-h-10 items-center font-semibold underline underline-offset-4" href={shopVerificationHref(slug)}>Click here to verify your email</a>}/>}
    {data.canManage&&<><SubmissionFeedback message={brandError} attempt={brandAttempt}/><p className="text-xs text-muted-foreground">Logo: 512 × 512 · Banner: 1600 × 600 · JPG, PNG or WebP, max 5 MB. Public images.</p></>}
    {data.canManage&&data.store.description&&<p className="max-w-3xl whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{data.store.description}</p>}
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-extrabold sm:text-2xl">{productId?"Product details":"Product catalogue"}</h2>{productId&&<Button variant="link" onClick={()=>navigate('/shop/'+encodeURIComponent(slug))}>All products</Button>}
          <p className="mt-1 text-sm text-muted-foreground">{data.canManage?"Detailed goods, seller-defined variants and current available stock.":"Request products from the seller. Online payment and delivery are not yet available."}</p>
        </div>
        {data.canManage?<Button onClick={()=>{setCategory(data.store.category);setFormError('');setProductOpen(true)}}><Plus className="mr-2 size-4"/>Add product</Button>:<Button type="button" variant="outline" onClick={openCart}><ShoppingCart className="size-4"/> View cart <span aria-live="polite">({totalCartCount})</span></Button>}
      </div>
      {!productId&&!data.canManage&&<div className="space-y-3">
        <Input value={catalogueQuery} onChange={e=>setCatalogueQuery(e.target.value)} aria-label="Search store products" placeholder="Search products…" maxLength={100} className="min-h-11 rounded-xl"/>
        <div className="flex gap-3 overflow-x-auto pb-2" aria-label="Product categories">{['',...catalogueCategories].map(category=><button type="button" key={category||'all'} aria-pressed={category===catalogueCategory} onClick={()=>setCatalogueCategory(category)} className="flex w-20 shrink-0 flex-col items-center gap-1 text-xs text-muted-foreground"><span className={'grid size-12 place-items-center rounded-full border bg-muted '+(category===catalogueCategory?'border-2 border-primary text-primary':'border-border')}><Package className="size-5" aria-hidden/></span><span className="line-clamp-2">{category||'All'}</span></button>)}</div>
        {!shownProducts.length&&(query||catalogueCategory)&&<p role="status" className="text-sm text-muted-foreground">No matching products. Try another search or category.</p>}
      </div>}
      {shownProducts.length&&!productId&&!data.canManage?<div className="grid min-w-0 grid-cols-1 gap-3 min-[340px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{shownProducts.map(product=>{
 const variants=product.variants.filter(v=>v.active),v=variants.length===1?variants[0]:undefined,min=cataloguePrice(variants)
 const open=()=>navigate('/shop/'+encodeURIComponent(slug)+'?product='+encodeURIComponent(product.id))
 return <Card key={product.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border-border/70"><button type="button" onClick={open} className="w-full text-left" aria-label={'View product '+product.name}><div className="m-2 grid aspect-square place-items-center overflow-hidden rounded-lg bg-muted">{product.images[0]?<img src={product.images[0]} alt="" loading="lazy" className="h-full w-full object-contain"/>:<Package className="size-9 text-primary/50"/>}</div><div className="space-y-1 p-3"><p className="ievx-grid-price break-all text-sm font-bold text-primary">{min?(min.from?'From ':'')+(min.currency==='GHS'?price(min.minor):min.currency+' '+(min.minor/100).toFixed(2)):'View details'}</p><h3 className="ievx-grid-two-line line-clamp-2 text-sm font-medium">{product.name}</h3></div></button><div className="mt-auto px-3 pb-3">{v&&product.productKind==='GOODS'?<Button type="button" size="sm" className="min-h-10 max-w-full rounded-full px-2" disabled={checkoutLocked||!canAddBasketUnit(basket,v.id,v.available)} onClick={()=>addToCart(v)} aria-label={'Add to cart: '+product.name+', '+v.title}>{v.available<=0?'Out of stock':basket[v.id]?'Add another':'Add to cart'}</Button>:<Button type="button" variant="outline" size="sm" className="min-h-10 rounded-full" onClick={open}>View details ›</Button>}</div></Card>
 })}</div>:shownProducts.length?<div className={'grid min-w-0 items-start gap-5 '+(productId?'grid-cols-1':'sm:grid-cols-2 lg:grid-cols-3')}>
        {shownProducts.map(product=><Card key={product.id} className={'min-w-0 overflow-hidden rounded-2xl border-border/70 '+(productId?'grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]':'')}>
          <ProductGallery key={product.id} images={product.images} name={product.name}/>
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{product.category}</Badge>{data.canManage&&<Badge variant="outline">{product.status}</Badge>}</div>
            <h3 className="break-words text-xl font-extrabold">{product.name}</h3>
            <section className="space-y-2 rounded-xl border p-3"><h4 className="font-semibold">Product description</h4><p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{product.description?.trim()||product.shortDesc?.trim()||'The seller has not provided a product description.'}</p></section>
            <section className="space-y-2 rounded-xl border p-3"><h4 className="font-semibold">Product specifications</h4><dl className="divide-y text-sm">{productSpecifications(product).map(([k,v])=><div className="grid grid-cols-2 gap-2 py-2" key={k}><dt className="min-w-0 break-words text-muted-foreground">{k}</dt><dd className="min-w-0 break-words font-medium">{v}</dd></div>)}</dl>{!productSpecifications(product).some(([key])=>!['Brand','Category'].includes(key))&&<p className="text-sm text-muted-foreground">No additional technical specifications supplied by the seller.</p>}</section>
            <div className="space-y-2">
              {product.variants.map(v=><div key={v.id} className="rounded-xl border bg-card p-3 text-xs">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold">{v.title}</span><span className="text-base font-extrabold text-primary">{price(v.priceMinor)}</span></div>
                <p className="mt-1 text-muted-foreground">SKU: {v.sku}{product.productKind==='GOODS'?' · Available: '+v.available:''}</p>
                {!data.canManage&&product.productKind==='GOODS'&&v.active&&<div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{v.available>0?'In cart':'Unavailable'}</span>
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${product.name}, ${v.title}, quantity`}>
                    <Button type="button" size="sm" variant="outline" className="size-9 p-0" disabled={!basket[v.id]||quoteLoading||loading}
                      onClick={()=>selectQty(v.id,(basket[v.id]??0)-1,v.available)} aria-label={`Remove one ${v.title}`}>−</Button>
                    <span className="w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">{basket[v.id]??0}</span>
                    <Button type="button" size="sm" variant="outline" className="size-9 p-0"
                      disabled={!canAddBasketUnit(basket,v.id,v.available)||quoteLoading||loading}
                      onClick={()=>selectQty(v.id,(basket[v.id]??0)+1,v.available)} aria-label={`Add one ${v.title}`}>+</Button>
                  </div>
                </div>}
                {!data.canManage&&product.productKind==='GOODS'&&v.active&&<Button type="button" size="sm" className="mt-2 w-full" disabled={checkoutLocked||!canAddBasketUnit(basket,v.id,v.available)} onClick={()=>addToCart(v)} aria-label={'Add to cart: '+product.name+', '+v.title}><ShoppingCart className="size-4"/>{v.available<=0?'Out of stock':basket[v.id]?'Add another':'Add to cart'}</Button>}
                {data.canManage&&v.active&&product.status!=='ARCHIVED'&&data.store.status!=='SUSPENDED'&&<Button size="sm" variant="outline" className="mt-2 w-full" disabled={busy} onClick={()=>{setFormError('');setPriceVariant(v);setNewPrice((v.priceMinor/100).toFixed(2))}}>Edit price</Button>}
                {data.canManage&&product.productKind==='GOODS'&&<Button size="sm" variant="outline" className="mt-2 w-full" onClick={()=>{setFormError('');setStockVariant(v);setDelta('10');setReason('New stock received from supplier')}}>Adjust inventory</Button>}
              </div>)}
            </div>
            {product.productKind==='GOODS'&&((data.canManage&&user&&product.detailsRevision)?<MarketplaceModelPanel key={user.id+':'+product.id+':'+product.detailsRevision} id={product.id} name={product.name} owner={user.id} productRevision={product.detailsRevision} canPublish={!!user.emailVerifiedAt&&product.status==='ACTIVE'&&data.store.status==='ACTIVE'} removalOnly={product.status==='ARCHIVED'||data.store.status==='SUSPENDED'}/>:!data.canManage&&productId&&product.status==='ACTIVE'&&data.store.status==='ACTIVE'?<MarketplaceModelPanel key={(user?.id??'guest')+':'+product.id} id={product.id} name={product.name}/>:null)}
            {data.canManage&&user&&product.status!=='ARCHIVED'&&data.store.status!=='SUSPENDED'&&<EditProductDetails key={product.id+':'+product.detailsRevision} product={product} slug={slug} owner={user.id} onSaved={()=>void load()}/>}
            {data.canManage&&product.status==='DRAFT'&&<Button className="w-full" disabled={busy} onClick={()=>void publishProduct(product,'ACTIVE')}>Publish product</Button>}
            {data.canManage&&product.status==='ACTIVE'&&<Button className="w-full" size="sm" variant="outline" disabled={busy} onClick={()=>void publishProduct(product,'ARCHIVED')}>Archive product</Button>}
            {!data.canManage&&product.productKind!=='GOODS'&&<p className="text-xs text-muted-foreground">Catalogue listing only</p>}
          </CardContent>
        </Card>)}
      </div>:<div className="rounded-2xl border border-dashed px-5 py-14 text-center"><Box className="mx-auto size-12 text-primary/30"/><h3 className="mt-3 font-bold">No published products yet</h3><p className="mt-2 text-sm text-muted-foreground">{data.canManage?'Add your first product and its variants to begin.':'Check this store again as it adds products.'}</p></div>}
    </section>
    {!data.canManage&&data.store.description&&<section className="rounded-xl border bg-card p-3"><h2 className="font-semibold">About this store</h2><p className="mt-1 max-w-3xl whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{data.store.description}</p></section>}
    {!data.canManage&&<><div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-3 z-30 md:bottom-6 md:right-6"><Button onClick={openCart} className="gap-2 shadow-lg" aria-label={'Open shopping cart ('+totalCartCount+')'}><ShoppingCart className="size-5"/><span>Cart ({totalCartCount})</span>{cartCount>0&&<span className="border-l border-primary-foreground/30 pl-2">This seller: {price(estimate)}</span>}</Button></div>
    <Dialog open={cartOpen} onOpenChange={open=>{if(!submitting)setCartOpen(open)}}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col gap-3 overflow-y-auto rounded-2xl">
      <DialogHeader><DialogTitle><ShoppingCart className="mr-2 inline size-5"/>{submitted&&!lines.length?"Request submitted":"Your cart"} · {data.store.name}</DialogTitle></DialogHeader>
      <section className="space-y-2" aria-label="Basket price and stock review">
      {(lines.length>0||!!submitted)&&<ol aria-label="Purchase request progress" className="grid grid-cols-3 gap-1 rounded-xl bg-muted/50 p-2 text-center text-xs font-semibold">{['Cart','Review','Request'].map((step,index)=><li key={step} aria-current={index===(submitted?2:quote?1:0)?'step':undefined} className={'min-w-0 rounded-lg px-1 py-2 '+(index===(submitted?2:quote?1:0)?'bg-primary text-primary-foreground':'text-muted-foreground')}>{index+1}. {step}</li>)}</ol>}
      {submitted&&<div role="status" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4"><CheckCircle2 className="size-9 text-primary"/><h2 className="text-xl font-bold">Purchase request sent</h2><Badge variant="secondary">Awaiting seller confirmation</Badge><p className="text-sm text-muted-foreground">Your request is saved under My purchase requests. No payment has been collected.</p><p className="break-all text-xs">Reference: {submitted}</p><div className="flex flex-wrap gap-2"><Button onClick={()=>{setCartOpen(false);navigate('/purchase-requests/'+encodeURIComponent(submitted))}}>View request details</Button><Button variant="outline" onClick={()=>{setCartOpen(false);navigate('/purchase-requests')}}>All purchase requests</Button></div></div>}
      {totalCartCount>0&&<p className="text-sm text-muted-foreground">{totalCartCount} items across all sellers · {cartCount} from this seller.</p>}
      {otherCarts.length>0&&<section className="rounded-xl border p-3"><h3 className="font-semibold">Other seller baskets</h3>{otherCarts.map(([key,b])=><Button key={key} variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal break-all text-left" disabled={submitting} onClick={()=>{setCartOpen(false);navigate('/shop/'+encodeURIComponent(key)+'?cart=1')}}>{key} · {Object.values(b).reduce((n,q)=>n+q,0)} items · View basket ›</Button>)}</section>}
      {lines.length>0?<>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-extrabold">Your cart</h2>
          <p className="mt-1 text-xs text-muted-foreground">Stock and prices checked on the server.</p></div>
        <Button disabled={!lines.length||unavailableLines.length>0||checkoutLocked} onClick={()=>void reviewBasket()}>
          {quoteLoading?<Loader2 className="mr-2 size-4 animate-spin"/>:<CheckCircle2 className="mr-2 size-4"/>}
          {quoteLoading?'Checking catalogue…':'Review purchase request'}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Up to 15 options and 50 units per review.</p>
        {lines.length>0&&<Button variant="outline" size="sm" disabled={checkoutLocked} onClick={()=>{quoteEpoch.current++;setBasket({});setQuote(null);setQuoteError('')}}>Clear this seller's basket</Button>}
      </div>
      {lines.length>0&&<div className="mt-3 space-y-1" aria-label="Cart items">{lines.map(line=>{
        const product=data.products.find(p=>p.variants.some(v=>v.id===line.variantId))
        const variant=product?.variants.find(v=>v.id===line.variantId)
        return <div key={line.variantId} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2 text-sm">{product?.images[0]?<img src={product.images[0]} alt="" className="size-14 shrink-0 rounded-lg object-cover"/>:<Package className="size-8 text-muted-foreground"/>}<div className="min-w-0 flex-1"><strong>{product?.name??'Unavailable item'}</strong><p className="text-xs text-muted-foreground">{variant?.title??'Option'} × {line.quantity}</p><div className="mt-1 flex flex-wrap items-center gap-1"><Button size="sm" variant="outline" className="min-h-11 min-w-11" disabled={checkoutLocked} onClick={()=>selectQty(line.variantId,line.quantity-1,variant?.available??0)} aria-label={'Decrease '+(product?.name??'item')}>−</Button><Button size="sm" variant="outline" className="min-h-11 min-w-11" disabled={checkoutLocked||!variant?.active||!canAddBasketUnit(basket,line.variantId,variant.available)} onClick={()=>selectQty(line.variantId,line.quantity+1,variant?.available??0)} aria-label={'Increase '+(product?.name??'item')}>+</Button><Button type="button" variant="ghost" size="sm" disabled={checkoutLocked} onClick={()=>selectQty(line.variantId,0,variant?.available??0)}>Remove</Button></div></div><strong className="shrink-0">{variant?price(variant.priceMinor*line.quantity):'—'}</strong></div>
      })}</div>}
      {unavailableLines.length>0&&!loading&&<p role="alert" className="mt-3 rounded-xl border p-3 text-sm">Some selected items are no longer available in the chosen quantity. Reduce their quantities or clear the selection to start again.</p>}
      {quoteError&&<div role="alert"  className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{quoteError}</div>}
      {lines.length>0&&!quote&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 p-3 font-semibold"><span>Estimated subtotal</span><span>{price(estimate)}</span></div>}
      {quote&&<div className="mt-3 space-y-3 rounded-2xl border border-primary/25 bg-card p-3"><h3 className="font-bold">Purchase request review</h3>
        {quote.items.map(item=><div key={item.variantId} className="flex flex-wrap justify-between gap-3 border-b pb-2 text-sm">
          <div><span className="font-semibold">{item.productName}</span> <span className="text-muted-foreground">{item.variantTitle} × {item.quantity}</span></div>
          <span className="font-bold tabular-nums">{price(item.lineMinor)}</span>
        </div>)}
        <div className="flex items-center justify-between gap-2"><span className="text-sm font-bold">Merchandise subtotal</span><strong className="text-xl tabular-nums text-primary">{price(quote.totalMinor)}</strong></div>
        <p className="text-xs text-muted-foreground">Seller confirmation is required. Online payment and delivery are not yet enabled; nothing will be charged.</p><p className="text-xs text-muted-foreground">{quote.notice}</p>
        {user?<Button className="min-h-11 w-full rounded-xl" disabled={checkoutLocked} onClick={()=>void submitCheckout()}>{submitting?'Submitting…':'Submit purchase request'}</Button>:<Button className="w-full" onClick={()=>navigate('/signin?continue=%2Fcart')}>Sign in to submit request</Button>}
      </div>}
      {!quote&&<p className="mt-3 text-xs text-muted-foreground">Add available products to your cart, then check the live catalogue. No inventory is held and no order or payment will be created.</p>}
      </>:!submitted?<div className="space-y-3 py-5 text-center"><p className="font-bold">{otherCarts.length?"This seller’s basket is empty":"Your cart is empty"}</p><p className="text-sm text-muted-foreground">Add products to start a purchase request.</p>{user&&<Button variant="outline" onClick={()=>{setCartOpen(false);navigate('/purchase-requests')}}>My purchase requests</Button>}</div>:null}
    </section><DialogFooter><Button variant="outline" disabled={submitting} onClick={()=>setCartOpen(false)}>Continue shopping</Button></DialogFooter></DialogContent></Dialog></>}
    {data.canManage&&<MarketplacePaymentSettings key={slug} slug={slug}/>}
    {user&&<div ref={requestsRef} className="scroll-mt-20"><MarketplaceRequests key={user.id+':'+slug+':'+data.canManage} slug={slug} seller={data.canManage} quote={null} onInventoryChanged={load} onSubmitted={()=>{}}/></div>}
    {!user&&!data.canManage&&<Button variant="outline" onClick={()=>navigate('/signin?continue=%2Fcart')}>Sign in to submit purchase requests</Button>}
    <p className="rounded-xl border bg-muted/30 p-4 text-xs leading-6 text-muted-foreground">
      <CheckCircle2 className="mr-1 inline size-4 text-primary"/> Product listings show seller-provided descriptions and inventory. Platform checkout, order delivery and refunds are not yet enabled for independent stores. Unverified sellers are not represented as verified.
    </p>
  </div>
  <Dialog open={locationOpen} onOpenChange={open=>{if(!busy)setLocationOpen(open)}}>
    <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-lg flex-col gap-3 overflow-hidden rounded-2xl">
      <DialogHeader><DialogTitle>Store location</DialogTitle></DialogHeader>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-1"><SubmissionFeedback message={locationError} attempt={locationAttempt}/><StoreLocationFields value={location} onChange={setLocation} disabled={busy}/></div>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setLocationOpen(false)}>Cancel</Button><Button disabled={busy} onClick={()=>void saveLocation()}>{busy?'Saving…':'Save location'}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
  <Dialog open={productOpen} onOpenChange={setProductOpen}>
    <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-2xl flex-col gap-3 overflow-hidden rounded-2xl" onOpenAutoFocus={e=>e.preventDefault()}>
      <DialogHeader><DialogTitle>Add a new product</DialogTitle></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-1 py-1">
        <SubmissionFeedback message={formError} attempt={formAttempt}/>
        <div><Label htmlFor="product-name">Product name</Label><Input id="product-name" maxLength={150} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Handwoven Kente cloth"/></div>
        <div><Label htmlFor="product-category">Category</Label><MarketplaceSelect id="product-category" options={MARKETPLACE_CATEGORIES} value={category} onChange={setCategory} placeholder="Choose product category"/></div>
        <div><Label htmlFor="product-kind">Listing type</Label><select id="product-kind" className="h-11 w-full rounded-md border border-input bg-background px-3" value={productKind} onChange={e=>setProductKind(e.target.value as typeof productKind)}><option value="GOODS">Physical product</option><option value="SERVICE">Service (catalogue listing only)</option><option value="DIGITAL">Digital product (catalogue listing only)</option></select></div><div><Label htmlFor="product-brand">Brand or manufacturer (optional)</Label><Input id="product-brand" maxLength={100} value={brand} onChange={e=>setBrand(e.target.value)}/></div>
        <div><Label htmlFor="product-description">Full description</Label><Textarea id="product-description" rows={5} maxLength={8000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Materials, size, care, origin, condition and other product details"/></div>
        <div className="space-y-2"><Label>Product specifications (optional)</Label><p className="text-xs text-muted-foreground">Add size, material, RAM, storage, colour, service duration or any other relevant detail.</p>{specs.map((spec,i)=><div key={i} className="grid grid-cols-1 gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_1fr_auto]"><Input aria-label={'Specification name '+(i+1)} placeholder="e.g. RAM" value={spec.field} onChange={e=>setSpecs(prev=>prev.map((row,j)=>j===i?{...row,field:e.target.value}:row))}/><Input aria-label={'Specification value '+(i+1)} placeholder="e.g. 16 GB" value={spec.value} onChange={e=>setSpecs(prev=>prev.map((row,j)=>j===i?{...row,value:e.target.value}:row))}/><Button type="button" variant="outline" size="sm" onClick={()=>setSpecs(prev=>prev.filter((_,j)=>j!==i))}>Remove</Button></div>)}<Button type="button" variant="outline" size="sm" disabled={specs.length>=30} onClick={()=>setSpecs(prev=>[...prev,{field:'',value:''}])}>Add specification</Button></div>
        <div className="space-y-3"><Label htmlFor="product-featured">Featured image</Label><Input id="product-featured" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading||busy} onChange={e=>{void uploadImages(e.target.files,true);e.target.value=''}}/><Label htmlFor="product-gallery">Gallery images (up to 9 additional)</Label><Input id="product-gallery" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading||busy||!images.length||images.length>=10} onChange={e=>{void uploadImages(e.target.files,false);e.target.value=''}}/>{uploading&&<p role="status" className="text-sm">Uploading images…</p>}<div className="grid grid-cols-3 gap-2">{images.map((url,i)=><div key={url} className="min-w-0 space-y-1"><img src={url} alt={i===0?'Featured image':'Gallery image'} className="aspect-square w-full rounded-lg object-cover"/><p className="text-xs">{i===0?'Featured':'Gallery'}</p><Button type="button" size="sm" variant="outline" className="w-full" disabled={busy||uploading} onClick={()=>setImages(prev=>prev.filter((_,j)=>j!==i))}>Remove</Button></div>)}</div><p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 5 MB each. Listing images are public; do not upload private documents.</p></div>
        <div className="space-y-2"><Label>Price and variants</Label>{variantLines.map((v,i)=><div key={i} className="space-y-2 rounded-xl border p-3"><Label htmlFor={'variant-title-'+i}>Option name</Label><Input id={'variant-title-'+i} value={v.title} placeholder="e.g. Large / Black" onChange={e=>setVariantLines(prev=>prev.map((r,j)=>j===i?{...r,title:e.target.value}:r))}/><div className="grid gap-2 sm:grid-cols-2"><div><Label htmlFor={'variant-sku-'+i}>SKU (optional)</Label><Input id={'variant-sku-'+i} value={v.sku} placeholder="Automatically generated" onChange={e=>setVariantLines(prev=>prev.map((r,j)=>j===i?{...r,sku:e.target.value}:r))}/></div><div><Label htmlFor={'variant-cost-'+i}>Price (₵)</Label><Input id={'variant-cost-'+i} value={v.price} inputMode="decimal" placeholder="0.00" onChange={e=>setVariantLines(prev=>prev.map((r,j)=>j===i?{...r,price:e.target.value}:r))}/></div></div>{variantLines.length>1&&<Button type="button" size="sm" variant="outline" onClick={()=>setVariantLines(prev=>prev.filter((_,j)=>j!==i))}>Remove option</Button>}</div>)}<Button type="button" variant="outline" size="sm" disabled={variantLines.length>=24} onClick={()=>setVariantLines(prev=>[...prev,{title:'',sku:'',price:''}])}>Add variant</Button></div>
        <p className="text-xs text-muted-foreground">Physical stock starts at zero. Add stock after creating a draft. Services and digital items can be listed but do not support purchase requests or checkout yet.</p>
      </div>
      <DialogFooter className="shrink-0 border-t pt-3"><Button variant="outline" onClick={()=>setProductOpen(false)} disabled={busy||uploading}>Cancel</Button><Button disabled={busy||uploading||!category||variantLines.some(v=>!v.title.trim()||!v.price.trim())||name.trim().length<3||description.trim().length<15} onClick={()=>void submitProduct()}>{busy&&<Loader2 className="mr-1 size-4 animate-spin"/>}Create draft</Button></DialogFooter>
    </DialogContent>
  </Dialog>
  <Dialog open={priceVariant!==null} onOpenChange={open=>{if(!open&&!busy)setPriceVariant(null)}}>
    <DialogContent className="rounded-2xl">
      <DialogHeader><DialogTitle>Edit product price</DialogTitle></DialogHeader>
      <SubmissionFeedback message={formError} attempt={formAttempt}/>
      <p className="text-sm text-muted-foreground">{priceVariant?.title} · SKU {priceVariant?.sku}. Stock quantities are not changed.</p>
      <div><Label htmlFor="variant-price">New price (₵)</Label><Input id="variant-price" inputMode="decimal" value={newPrice} onChange={e=>setNewPrice(e.target.value)} disabled={busy}/></div>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setPriceVariant(null)}>Cancel</Button><Button disabled={busy||!newPrice.trim()} onClick={()=>void savePrice()}>{busy?'Saving…':'Save price'}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
  <Dialog open={stockVariant!==null} onOpenChange={open=>{if(!open)setStockVariant(null)}}>
    <DialogContent className="rounded-2xl">
      <DialogHeader><DialogTitle>Adjust physical inventory</DialogTitle></DialogHeader>
      <SubmissionFeedback message={formError} attempt={formAttempt}/>
      <p className="text-sm text-muted-foreground">Variant: <strong>{stockVariant?.sku}</strong>. Use a positive number to receive goods or a negative number to record an authorized stock reduction.</p>
      <div><Label htmlFor="stock-delta">Quantity change</Label><Input id="stock-delta" inputMode="numeric" value={delta} onChange={e=>setDelta(e.target.value)}/></div>
      <div><Label htmlFor="stock-reason">Reason for this inventory movement</Label><Textarea id="stock-reason" value={reason} maxLength={200} onChange={e=>setReason(e.target.value)}/></div>
      <DialogFooter><Button variant="outline" onClick={()=>setStockVariant(null)} disabled={busy}>Cancel</Button><Button disabled={busy||!reason.trim()} onClick={()=>void adjustStock()}>Record adjustment</Button></DialogFooter>
    </DialogContent>
  </Dialog>
 </div>
}
