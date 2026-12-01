'use client'
import {useEffect,useState} from 'react'
import {Package,Film,Wrench,ArrowRight,BriefcaseBusiness} from 'lucide-react'
import {api} from '../api'
import {navigate} from '../router'
import {money} from '../format'
import {cataloguePrice} from '@/lib/catalogue-price'
const productPrice=(variants:Product['product']['variants'])=>{const v=cataloguePrice(variants);return v?(v.from?'From ':'')+money(v.minor,v.currency):'View product ›'}

type Product={storeSlug:string;storeName:string;product:{id:string;name:string;images:string[];variants:{priceMinor:number;currency:string;active:boolean}[]}}
type Service={id:string;displayName:string;category:string;community:string}
type Job={id:string;title:string;city:string;employmentType:string;org:{name:string}}
type Clip={id:string;posterUrl:string;event:{title:string;slug:string}}
function TeaserImage({url,kind}:{url?:string;kind:'product'|'clip'}){
 const [failed,setFailed]=useState(false)
 return <div className="relative grid aspect-[16/10] w-full place-items-center overflow-hidden bg-muted">
 {kind==='product'?<Package className="size-8 text-primary/60" aria-hidden/>:<Film className="size-8 text-primary/60" aria-hidden/>}
 {url&&!failed&&<img src={url} alt="" loading="lazy" onError={()=>setFailed(true)} className="absolute inset-0 h-full w-full object-cover"/>}
 </div>
}
function Rail({title,path,children}:{title:string;path:string;children:React.ReactNode}){
 return <section className="mb-6" aria-label={title}><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-bold sm:text-xl">{title}</h2><button type="button" onClick={()=>navigate(path)} className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-primary">See all <ArrowRight className="size-4" aria-hidden/></button></div><div className="flex snap-x gap-3 overflow-x-auto pb-2">{children}</div></section>
}
const card='ievx-catalogue-teaser w-40 shrink-0 snap-start overflow-hidden rounded-xl border bg-card text-left shadow-sm hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary sm:w-44'
export function DiscoverActivity(){
 const [jobs,setJobs]=useState<Job[]>([]),[featured,setFeatured]=useState<Service[]>([])
 const [products,setProducts]=useState<Product[]>([]),[services,setServices]=useState<Service[]>([]),[clips,setClips]=useState<Clip[]>([])
 useEffect(()=>{const controller=new AbortController(),options={signal:controller.signal}
  void api.get<{items:Product[]}>('/discovery/products',options).then(r=>{if(!controller.signal.aborted)setProducts(r.items.slice(0,8))}).catch(()=>{})
  void api.get<{items:Service[]}>('/discovery/featured-services',options).then(r=>{if(!controller.signal.aborted)setFeatured(r.items.slice(0,8))}).catch(()=>{})
  void api.get<{items:Service[]}>('/service-providers/discover?country=GH&category=&community=',options).then(r=>{if(!controller.signal.aborted)setServices(r.items.slice(0,8))}).catch(()=>{})
  void api.get<{items:Job[]}>('/discovery/jobs',options).then(r=>{if(!controller.signal.aborted)setJobs(r.items.slice(0,8))}).catch(()=>{})
  void api.get<{clips:Clip[]}>('/discovery/reels',options).then(r=>{if(!controller.signal.aborted)setClips(r.clips.slice(0,8))}).catch(()=>{})
  return()=>controller.abort()
 },[])
 return <>
 {clips.length>0&&<Rail title="Creator moments" path="/reels">{clips.map(c=><button key={c.id} type="button" className={card} onClick={()=>navigate('/event/'+encodeURIComponent(c.event.slug))}><TeaserImage key={c.posterUrl} url={c.posterUrl} kind="clip"/><div className="ievx-teaser-copy space-y-1 p-2.5"><p className="text-xs font-semibold text-primary">Event preview</p><p className="ievx-teaser-title line-clamp-2 text-sm font-bold">{c.event.title}</p></div></button>)}</Rail>}
 {products.length>0&&<Rail title="Recently published products" path="/shop">{products.map(({storeSlug,storeName,product:p})=><button type="button" key={p.id} onClick={()=>navigate('/shop/'+encodeURIComponent(storeSlug)+'?product='+encodeURIComponent(p.id))} className={card}><TeaserImage key={p.images[0]??p.id} url={p.images[0]} kind="product"/><div className="ievx-teaser-copy space-y-1 p-2.5"><p className="ievx-teaser-title line-clamp-2 text-sm font-bold">{p.name}</p><p className="ievx-teaser-meta truncate text-xs text-muted-foreground">{storeName}</p><p className="ievx-teaser-footer ievx-grid-price break-all text-sm font-semibold text-primary">{productPrice(p.variants)}</p></div></button>)}</Rail>}
 {jobs.length===0&&<div className="mb-6 flex items-center justify-between gap-3 rounded-xl border bg-card p-3"><div className="flex items-center gap-2"><BriefcaseBusiness className="size-5 text-primary"/><span className="text-sm font-semibold">Jobs & opportunities</span></div><button type="button" className="text-sm font-semibold text-primary" onClick={()=>navigate('/jobs')}>Browse ›</button></div>}
 {jobs.length>0&&<Rail title="Jobs & opportunities" path="/jobs">{jobs.map(j=><button key={j.id} type="button" className={card+' space-y-1 p-3'} onClick={()=>navigate('/jobs/'+encodeURIComponent(j.id))}><BriefcaseBusiness className="size-7 text-primary"/><p className="ievx-teaser-title line-clamp-2 text-sm font-bold">{j.title}</p><p className="ievx-teaser-meta truncate text-xs text-muted-foreground">{j.org.name}</p><p className="ievx-teaser-meta text-xs text-muted-foreground">{j.city} · {j.employmentType.toLowerCase().replace(/_/g,' ')}</p><p className="ievx-teaser-footer text-xs font-semibold text-primary">View vacancy ›</p></button>)}</Rail>}
 {featured.length>0&&<Rail title="Featured services" path="/services">{featured.map(p=><button type="button" key={p.id} className={card+' space-y-1 p-3'} onClick={()=>navigate('/services/enquiries?provider='+encodeURIComponent(p.id))}><Wrench className="size-7 text-primary" aria-hidden/><p className="text-xs font-semibold text-primary">Featured</p><p className="ievx-teaser-title line-clamp-2 text-sm font-bold">{p.displayName}</p><p className="ievx-teaser-meta line-clamp-2 text-xs text-muted-foreground">{p.category.replace(/_/g,' ')} · {p.community}</p><p className="ievx-teaser-footer text-xs font-semibold text-primary">Request quote</p></button>)}</Rail>}
 {services.length>0&&<Rail title="Find local services" path="/services">{services.map(p=><button type="button" key={p.id} className={card+' space-y-1 p-3'} onClick={()=>navigate('/services/enquiries?provider='+encodeURIComponent(p.id))}><Wrench className="size-7 text-primary" aria-hidden/><p className="ievx-teaser-title line-clamp-2 text-sm font-bold">{p.displayName}</p><p className="ievx-teaser-meta line-clamp-2 text-xs text-muted-foreground">{p.category.replace(/_/g,' ')} · {p.community}</p><p className="ievx-teaser-footer text-xs font-semibold text-primary">Request quote</p></button>)}</Rail>}
 </>
}
