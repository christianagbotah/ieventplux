'use client'
import {useEffect,useState} from 'react'
import {ShoppingCart,Package} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {navigate} from '../router'
import {usePortal} from '../store'
import {useShopCart,updateShopBasket,countCart,type Basket} from '../lib/shop-cart'
import {basketSelection} from '../lib/marketplace-basket'
import {MarketplaceActivity} from '../components/MarketplaceActivity'
type Catalogue={store:{name:string};products:{name:string;images:string[];variants:{id:string;title:string;priceMinor:number;available:number;active:boolean}[]}[];canManage:boolean}
const price=(n:number)=>'₵'+(n/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})
function StoreCart({slug,basket,scope}:{slug:string;basket:Basket;scope:string}){
 const [data,setData]=useState<Catalogue|null>(null),[failed,setFailed]=useState(false)
 useEffect(()=>{let active=true;setData(null);setFailed(false);api.get<Catalogue>('/marketplace/stores/'+encodeURIComponent(slug)).then(v=>{if(active)setData(v)}).catch(()=>{if(active)setFailed(true)});return()=>{active=false}},[slug])
 const lines=basketSelection(basket)
 const items=lines.map(line=>{const product=data?.products.find(p=>p.variants.some(v=>v.id===line.variantId));return {line,product,variant:product?.variants.find(v=>v.id===line.variantId)}})
 const total=items.reduce((n,x)=>n+(x.variant?.priceMinor??0)*x.line.quantity,0)
 return <section className="space-y-3 rounded-xl border bg-card p-3"><h2 className="font-bold">{data?.store.name??slug}</h2>{failed?<p role="alert" className="text-sm text-destructive">Store unavailable. You can remove this selection.</p>:!data?<p role="status" className="text-sm">Loading current catalogue…</p>:null}
 {items.map(({line,product,variant})=><div key={line.variantId} className="flex flex-wrap items-center gap-2 border-b pb-2 text-sm sm:flex-nowrap">{product?.images[0]?<img src={product.images[0]} alt="" className="size-10 rounded object-cover"/>:<Package className="size-8 text-muted-foreground"/>}<div className="min-w-0 flex-1"><strong className="break-words">{product?.name??'Saved product option'}</strong><p className="text-xs">{variant?.title??'Option'} × {line.quantity}</p>{data&&(!variant?.active||variant.available<line.quantity)&&<p className="text-xs text-destructive">Availability changed</p>}</div><span className="shrink-0 tabular-nums">{variant?price(variant.priceMinor*line.quantity):'—'}</span><Button size="sm" variant="ghost" className="min-h-11 sm:min-h-9" aria-label={'Remove '+(product?.name??'saved product option')} onClick={()=>updateShopBasket(scope,slug,prev=>{const next={...prev};delete next[line.variantId];return next})}>Remove</Button></div>)}
 <div className="flex flex-wrap items-center justify-between gap-2"><strong className="tabular-nums">Estimated subtotal {data?price(total):'—'}</strong><Button disabled={!data||data.canManage} onClick={()=>navigate('/shop/'+encodeURIComponent(slug)+'?cart=1')}>Proceed to checkout</Button></div><p className="text-xs text-muted-foreground">Prices and stock are rechecked before sending a purchase request to this seller.</p></section>
}
export default function MarketplaceCart(){const {user,booted}=usePortal();const scope=booted?(user?'user:'+user.id:'guest'):'';const cart=useShopCart(scope)
 return <div className="mx-auto max-w-5xl min-w-0 space-y-3 p-3 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="flex items-center gap-2 text-xl font-bold"><ShoppingCart className="size-5"/> My cart ({countCart(cart)})</h1><div className="ievx-compact-action-row flex flex-wrap gap-1">{user&&<Button variant="ghost" size="sm" onClick={()=>navigate('/purchase-requests')}>My purchase requests</Button>}<Button variant="ghost" size="sm" onClick={()=>navigate('/shop')}>Continue shopping</Button></div></div>{!booted?<p>Loading cart…</p>:Object.keys(cart).length===0?<p className="rounded-lg border p-6 text-center text-muted-foreground">Your cart is empty. Visit a store to add products.</p>:<><p className="text-sm text-muted-foreground">Check out separately with each seller. No payment is collected until online checkout is enabled.</p>{Object.entries(cart).map(([slug,basket])=><StoreCart key={scope+':'+slug} slug={slug} basket={basket} scope={scope}/>)}</>}{user&&<details className="rounded-xl border bg-card p-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Purchase activity</summary><MarketplaceActivity key={user.id} userId={user.id}/></details>}</div>
}
