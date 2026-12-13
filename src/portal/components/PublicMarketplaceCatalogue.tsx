'use client'
import {useEffect,useRef,useState} from 'react'
import {Package,ShoppingBag} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {parsePublicCatalogue,publicCatalogueHref,publicCataloguePrice,type PublicCatalogueItem} from '../lib/public-catalogue'

export function PublicMarketplaceCatalogue({query,onBrowseStores}:{query:string;onBrowseStores:()=>void}){
 const [items,setItems]=useState<PublicCatalogueItem[]>([]),[cursor,setCursor]=useState<string|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0)
 const generation=useRef(0),lock=useRef(false),seen=useRef(new Set<string>())
 async function load(next:string|null,rev:number){
  if(rev!==generation.current||lock.current)return
  lock.current=true;setLoading(true);setError('')
  try{
   const page=parsePublicCatalogue(await api.get<unknown>('/marketplace/catalogue?q='+encodeURIComponent(query.trim())+(next?'&cursor='+encodeURIComponent(next):'')))
   if(rev!==generation.current)return
   if(page.nextCursor!==null&&(page.nextCursor===next||seen.current.has(page.nextCursor)||!page.items.length))throw Error('Catalogue pagination could not be verified.')
   if(page.nextCursor)seen.current.add(page.nextCursor)
   setItems(prev=>next?[...prev,...page.items.filter(row=>!prev.some(old=>old.product.id===row.product.id))]:page.items)
   setCursor(page.nextCursor)
  }catch{if(rev===generation.current)setError('Products could not be loaded. Try again.')}
  finally{if(rev===generation.current){lock.current=false;setLoading(false)}}
 }
 useEffect(()=>{
  const rev=++generation.current
  lock.current=false;seen.current.clear();setItems([]);setCursor(null);setLoading(true);setError('')
  const timer=setTimeout(()=>void load(null,rev),250)
  return()=>{clearTimeout(timer);generation.current++;lock.current=false}
 // Each query gets its own request generation.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[query,retry])
 return <section id="marketplace-results" aria-label="Product catalogue" className="mx-auto max-w-6xl scroll-mt-20 py-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold sm:text-xl">Browse products</h2>{!loading&&<span className="text-xs text-muted-foreground">{items.length} {items.length===1?'product':'products'}{cursor?' loaded':''}</span>}</div>
  {loading&&!items.length?<div aria-busy="true" aria-label="Loading products" className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{Array.from({length:4},(_,i)=><div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-muted"/>)}</div>:null}
  {!!items.length&&<div className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">{items.map(item=><a key={item.product.id} href={publicCatalogueHref(item)} aria-label={'View product '+item.product.name} className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
    <div className="relative aspect-square overflow-hidden bg-muted">{item.product.images[0]?<img src={item.product.images[0]} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover"/>:<Package aria-hidden className="absolute left-1/2 top-1/2 size-12 -translate-x-1/2 -translate-y-1/2 text-muted-foreground"/>}</div>
    <div className="flex flex-1 min-w-0 flex-col gap-2 p-2 sm:p-3"><p className="min-h-6 break-words text-sm font-extrabold text-primary sm:text-base">{publicCataloguePrice(item)}</p><h3 className="ievx-grid-two-line line-clamp-2 min-w-0 break-words text-sm font-bold leading-5 sm:text-base">{item.product.name}</h3><p className="truncate text-xs text-muted-foreground">{item.storeName}</p><span className="mt-auto flex min-h-11 items-center justify-center rounded-lg border border-primary px-1 text-center text-xs font-semibold text-primary sm:text-sm">Choose &amp; add ›</span></div>
   </a>)}</div>}
  {error&&<div role="alert" className="mt-3 rounded-xl border p-3 text-sm"><p>{error}</p><Button variant="outline" className="mt-2 min-h-11" disabled={loading} onClick={()=>cursor&&items.length?void load(cursor,generation.current):setRetry(v=>v+1)}>Try again</Button></div>}
  {!loading&&!error&&!items.length&&<div className="mt-4 rounded-xl border border-dashed bg-card p-6 text-center"><ShoppingBag aria-hidden className="mx-auto size-9 text-muted-foreground"/><h3 className="mt-3 font-bold">No matching products</h3><p className="mt-1 text-sm text-muted-foreground">{query.trim()?'Try another product or seller name.':'Published products will appear here.'}</p><Button variant="outline" className="mt-3 min-h-11" onClick={onBrowseStores}>Browse storefronts</Button></div>}
  {cursor&&!error&&<div className="mt-4 flex justify-center"><Button variant="outline" className="min-h-11" disabled={loading} onClick={()=>void load(cursor,generation.current)}>{loading?'Loading…':'Load more products'}</Button></div>}
 </section>
}
