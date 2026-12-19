'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, BadgeCheck, Globe, LocateFixed,  ShoppingBag, Store, Search } from 'lucide-react'
import { SubmissionFeedback } from '@/components/ui/submission-feedback'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { api, ApiClientError } from '../api'
import { navigate } from '../router'
import {PublicMarketplaceCatalogue} from '../components/PublicMarketplaceCatalogue'

type ShopRow = {
  id:string;slug:string;name:string;tagline:string|null;category:string
  logoUrl:string|null;coverUrl:string|null;country:string;city:string|null
  verificationState:string;productCount:number;distanceKm?:number
}
export default function MarketplaceExplore() {
  const [query,setQuery]=useState('')
  const [mode,setMode]=useState<'products'|'stores'>('products')
  function selectMode(next:'products'|'stores'){if(next===mode)return;requestEpoch.current++;setMode(next);setQuery('');setStores([]);setError('');setNearby(false);setLocating(false);setLoading(true)}
  const [stores,setStores]=useState<ShopRow[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [nearby,setNearby]=useState(false)
  const [locating,setLocating]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const requestEpoch=useRef(0)
  const load=useCallback(async(q:string)=>{
    const epoch=++requestEpoch.current
    setLoading(true);setNearby(false);setLocating(false)
    try{
      const response=await api.get<{stores:ShopRow[]}>('/marketplace/stores'+(q?'?q='+encodeURIComponent(q):''))
      if(epoch!==requestEpoch.current)return
      setStores(response.stores)
      setError('')
    }catch(e){
      if(epoch!==requestEpoch.current)return
      setStores([])
      setError(e instanceof ApiClientError?e.message:'Could not load storefronts.')
    }finally{if(epoch===requestEpoch.current)setLoading(false)}
  },[])
  function changeQuery(value:string){requestEpoch.current++;setQuery(value);setLoading(true);setError('');setNearby(false);setLocating(false)}
  useEffect(()=>{if(mode!=='stores')return;const timer=setTimeout(()=>void load(query.trim()),250);return()=>{clearTimeout(timer);requestEpoch.current++}},[load,query,mode])
  function findNearby(){
    const epoch=++requestEpoch.current
    setError('');setLocating(true);setLoading(true);setNearby(false)
    const fail=(message:string)=>{if(epoch!==requestEpoch.current)return;setError(message);setAttempt(n=>n+1);setLocating(false);setLoading(false);setStores([])}
    if(!navigator.geolocation){fail('Location is unavailable on this device. You can still search by store name.');return}
    navigator.geolocation.getCurrentPosition(async position=>{
      if(epoch!==requestEpoch.current)return
      try{
        const result=await api.post<{stores:ShopRow[];radiusKm:number}>('/marketplace/stores/nearby',{latitude:position.coords.latitude,longitude:position.coords.longitude,q:query.trim()})
        if(epoch!==requestEpoch.current)return
        setStores(result.stores);setNearby(true);setLoading(false);setLocating(false)
      }catch(e){fail(e instanceof Error?e.message:'Nearby search could not be completed.')}
    },()=>fail('Location permission was denied or unavailable. Enable it to find stores near you.'),{enableHighAccuracy:false,timeout:12000,maximumAge:0})
  }
  return <div className="min-h-[68dvh] px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
    <section aria-label="Marketplace introduction" className="ievx-marketplace-toolbar mx-auto max-w-6xl">
      <div className="flex items-center justify-between gap-3"><div className="min-w-0"><h1 className="text-lg font-semibold tracking-tight sm:text-2xl">Marketplace</h1><p className="hidden text-sm text-muted-foreground sm:block">Discover independent stores and products.</p></div></div>
      <form className={mode==='stores'?'ievx-marketplace-search':'grid min-w-0'} onSubmit={e=>e.preventDefault()}>
        <div className="relative min-w-0"><Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/>
          <Input value={query} onChange={e=>changeQuery(e.target.value)} maxLength={90} placeholder={mode==='products'?'Find products or sellers…':'Find stores…'} aria-label={mode==='products'?'Search products':'Search stores'} className="h-11 pl-8 pr-9"/>
          {query&&<Button type="button" variant="ghost" size="icon" aria-label="Clear search" className="absolute inset-y-0 right-0 h-11 w-11" onClick={()=>changeQuery('')}>×</Button>}
        </div>
        {mode==='stores'&&<Button type="button" variant="outline" className="min-h-11 px-2 text-xs" disabled={locating||loading} onClick={findNearby}><LocateFixed className="size-4"/>{locating?'Locating…':'Near me'}</Button>}
      </form>
      <div className="ievx-marketplace-quick-actions">
        <Button variant="ghost" size="sm" aria-label="My purchase requests" onClick={()=>navigate('/purchase-requests')}><ShoppingBag className="size-4 shrink-0"/>Requests</Button>
        <Button variant="ghost" size="sm" onClick={()=>navigate('/cart')}>View cart</Button>
        <Button variant="ghost" size="sm" aria-label="Sell on iEventPlux" onClick={()=>navigate('/seller')}><Store className="size-4 shrink-0"/>Sell</Button>
      </div>
      {nearby&&<div className="flex flex-wrap items-center gap-2"><Button variant="ghost" size="sm" onClick={()=>void load(query.trim())}>All stores</Button><p role="status" className="text-xs text-muted-foreground">Within 50 km · approximate straight-line distance</p></div>}
      <p className="text-xs text-muted-foreground">Online checkout, shipping and refunds are not yet enabled.</p>
    </section>
    <div role="group" aria-label="Marketplace browsing mode" className="mx-auto mt-3 grid max-w-6xl grid-cols-2 gap-4 border-b">
      <Button aria-pressed={mode==='products'} variant="ghost" className={"min-h-11 rounded-none border-b-2 font-medium "+(mode==='products'?'border-primary text-primary':'border-transparent text-muted-foreground')} onClick={()=>selectMode('products')}>Products</Button>
      <Button aria-pressed={mode==='stores'} variant="ghost" className={"min-h-11 rounded-none border-b-2 font-medium "+(mode==='stores'?'border-primary text-primary':'border-transparent text-muted-foreground')} onClick={()=>selectMode('stores')}>Storefronts</Button>
    </div>
    {mode==='products'?<PublicMarketplaceCatalogue query={query} onBrowseStores={()=>selectMode('stores')}/>:<section id="marketplace-results" className="mx-auto max-w-6xl scroll-mt-20 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold sm:text-xl">Explore storefronts</h2>
        {!loading&&<span className="text-xs text-muted-foreground">{stores.length} {stores.length===1?'store':'stores'}</span>}
      </div>
      <SubmissionFeedback message={error} attempt={attempt} bringIntoView={attempt>0}/>
      {loading?<div className="mt-3 grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy>{Array.from({length:6},(_,i)=><div key={i} className="h-60 animate-pulse rounded-2xl bg-muted" />)}</div>:
        stores.length?<div className="mt-3 grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {stores.map(store=><Card key={store.id} className="group flex flex-col cursor-pointer gap-0 py-0 overflow-hidden rounded-lg border-0 shadow-none transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-primary" onClick={()=>navigate('/shop/'+store.slug)} role="link" tabIndex={0} aria-label={'Open '+store.name+' storefront'} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();navigate('/shop/'+store.slug)}}}>
            <div className="relative flex h-24 sm:h-32 items-end justify-start overflow-hidden bg-gradient-to-br from-emerald-900 to-slate-900 p-2.5">
              {store.coverUrl&&<img src={store.coverUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-65"/>}
              {store.logoUrl?<img src={store.logoUrl} alt="" loading="lazy" className="relative z-10 size-10 rounded-lg border-2 border-white bg-white object-contain shadow"/>:<Store className="relative z-10 size-9 text-emerald-200"/>}
            </div>
            <CardContent className="flex flex-1 flex-col gap-1.5 p-3">
              <div className="flex items-start justify-between gap-3">
                <h3 className="ievx-grid-two-line min-w-0 break-words line-clamp-2 text-sm sm:text-base font-semibold">{store.name}</h3>
                <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"/>
              </div>
              <p className="ievx-grid-two-line line-clamp-2 text-sm text-muted-foreground">{store.tagline||" "}</p>
              <div className="flex min-h-10 flex-wrap content-start gap-1">
                <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left">{store.category}</Badge>
                {store.verificationState==='VERIFIED'&&<Badge variant="secondary" className="gap-1"><BadgeCheck className="size-3"/>Verified seller</Badge>}
              </div>
              <p className="mt-auto flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground"><Globe className="size-3.5 shrink-0"/>{[store.city,store.country].filter(Boolean).join(', ')}{typeof store.distanceKm==='number'&&<span className="ml-auto font-semibold text-primary">{store.distanceKm.toFixed(1)} km away</span>}</p>
            </CardContent>
          </Card>)}
        </div>:<div className="mt-4 rounded-xl border border-dashed bg-card px-4 py-8 text-center">
          <ShoppingBag className="mx-auto size-11 text-primary/40"/>
          <h3 className="mt-4 text-lg font-bold">{nearby?'No located stores within 50 km':'No matching stores yet'}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{query.trim()?'Try a different store name or category.':nearby?'Try browsing all stores.':'New independent stores will appear here when published.'}</p>
          {query.trim()||nearby?<Button variant="outline" className="mt-3" onClick={()=>{if(query.trim())changeQuery('');else void load('')}}>Browse all stores</Button>:<Button className="mt-3" onClick={()=>navigate('/seller')}>Open a store</Button>}
        </div>}
    </section>}
  </div>
}
