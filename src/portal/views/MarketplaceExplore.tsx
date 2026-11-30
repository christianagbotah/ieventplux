'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, BadgeCheck, Globe, LocateFixed,  ShoppingBag, Store, Sparkles } from 'lucide-react'
import { SubmissionFeedback } from '@/components/ui/submission-feedback'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { api, ApiClientError } from '../api'
import { navigate } from '../router'

type ShopRow = {
  id:string;slug:string;name:string;tagline:string|null;category:string
  logoUrl:string|null;coverUrl:string|null;country:string;city:string|null
  verificationState:string;productCount:number;distanceKm?:number
}
export default function MarketplaceExplore() {
  const [query,setQuery]=useState('')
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
  useEffect(()=>{const timer=setTimeout(()=>void load(query.trim()),250);return()=>{clearTimeout(timer);requestEpoch.current++}},[load,query])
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
    <section aria-label="Marketplace introduction" className="rounded-2xl border bg-card p-3 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary"><Sparkles className="size-3.5"/>iEventPlux Marketplace</p>
          <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">Shop local businesses</h1>
          <p className="mt-1 text-sm text-muted-foreground">Discover products and independent stores across Ghana.</p>
        </div>
        <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={()=>navigate('/seller')}><Store className="mr-1.5 size-4"/>Create your store</Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button variant="outline" className="min-h-11 min-w-0 px-2 text-xs sm:hidden" onClick={()=>navigate('/seller')}><Store className="size-4 shrink-0"/>Create your store</Button>
        <Button variant="outline" className="min-h-11 min-w-0 px-2 text-xs sm:min-h-9 sm:text-sm" onClick={()=>navigate('/purchase-requests')}><ShoppingBag className="size-4 shrink-0"/ aria-label="My purchase requests">My requests</Button>
        <Button variant="outline" className="min-h-11 min-w-0 px-2 text-xs sm:min-h-9 sm:text-sm" onClick={()=>navigate('/cart')}>View cart</Button>
      </div>
    </section>
    <section id="marketplace-results" className="mx-auto max-w-6xl scroll-mt-20 py-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-primary">Discover stores</p>
          <h2 className="mt-1 text-lg font-bold sm:text-xl">Independent businesses</h2>
          <p className="mt-1 text-sm text-muted-foreground">Browse published stores.</p>
        </div>
        <form className="flex w-full gap-2 sm:max-w-sm" onSubmit={e=>e.preventDefault()}>
          <Input value={query} onChange={e=>changeQuery(e.target.value)} maxLength={90} placeholder="Find stores or categories…" aria-label="Search stores" className="h-11"/>
          {query&&<Button type="button" variant="outline" className="h-11" onClick={()=>changeQuery('')}>Clear</Button>}
        </form>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" disabled={locating||loading} onClick={findNearby}><LocateFixed className="size-4"/>{locating?'Locating…':'Near me'}</Button>{nearby&&<><Button variant="ghost" size="sm" onClick={()=>void load(query.trim())}>All stores</Button><p role="status" className="text-xs text-muted-foreground">Within 50 km · approximate straight-line distance</p></>}</div>
      <SubmissionFeedback message={error} attempt={attempt} bringIntoView={attempt>0}/>
      {loading?<div className="mt-5 grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy>{Array.from({length:6},(_,i)=><div key={i} className="h-60 animate-pulse rounded-2xl bg-muted" />)}</div>:
        stores.length?<div className="mt-5 grid grid-cols-1 gap-3 min-[340px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {stores.map(store=><Card key={store.id} className="group flex flex-col cursor-pointer overflow-hidden rounded-2xl border-border/70 transition-all hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl" onClick={()=>navigate('/shop/'+store.slug)} role="link" tabIndex={0} aria-label={'Open '+store.name+' storefront'} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();navigate('/shop/'+store.slug)}}}>
            <div className="relative flex h-24 sm:h-32 items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-900 to-slate-900">
              {store.coverUrl&&<img src={store.coverUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-65"/>}
              {store.logoUrl?<img src={store.logoUrl} alt="" loading="lazy" className="relative z-10 size-16 rounded-xl border-2 border-white bg-white object-contain shadow"/>:<Store className="relative z-10 size-11 text-emerald-200"/>}
            </div>
            <CardContent className="flex flex-1 flex-col gap-1.5 p-3">
              <div className="flex items-start justify-between gap-3">
                <h3 className="ievx-grid-two-line min-w-0 break-words line-clamp-2 text-sm sm:text-base font-bold">{store.name}</h3>
                <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"/>
              </div>
              <p className="ievx-grid-two-line line-clamp-2 text-sm text-muted-foreground">{store.tagline||" "}</p>
              <div className="flex min-h-12 flex-wrap content-start gap-2">
                <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left">{store.category}</Badge>
                {store.verificationState==='VERIFIED'&&<Badge variant="secondary" className="gap-1"><BadgeCheck className="size-3"/>Verified seller</Badge>}
              </div>
              <p className="mt-auto flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground"><Globe className="size-3.5 shrink-0"/>{[store.city,store.country].filter(Boolean).join(', ')}{typeof store.distanceKm==='number'&&<span className="ml-auto font-semibold text-primary">{store.distanceKm.toFixed(1)} km away</span>}</p>
            </CardContent>
          </Card>)}
        </div>:<div className="mt-10 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <ShoppingBag className="mx-auto size-11 text-primary/40"/>
          <h3 className="mt-4 text-lg font-bold">{nearby?'No located stores within 50 km':'No matching stores yet'}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{query.trim()?'Try a different store name or category.':nearby?'Try browsing all stores.':'New independent stores will appear here when published.'}</p>
          {query.trim()||nearby?<Button variant="outline" className="mt-3" onClick={()=>{if(query.trim())changeQuery('');else void load('')}}>Browse all stores</Button>:<Button className="mt-3" onClick={()=>navigate('/seller')}>Open a store</Button>}
        </div>}
      <div className="mt-9 rounded-2xl border bg-muted/40 p-4 text-xs leading-6 text-muted-foreground">
        <strong>Commerce rollout:</strong> Product catalogues and stock management are being introduced first. Buyer payments, shipping and refunds are not yet enabled on these new independent stores; no order will be charged before verified checkout is released.
      </div>
    </section>
  </div>
}
