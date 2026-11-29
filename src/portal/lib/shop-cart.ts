'use client'
import {useSyncExternalStore} from 'react'
import {basketSelection,canAddBasketUnit} from './marketplace-basket'
export type Basket=Record<string,number>
export type ShopCart=Record<string,Basket>
const empty:Basket=Object.freeze({})
const emptyCart:ShopCart=Object.freeze({})
const cache=new Map<string,{raw:string;value:ShopCart}>()
const listeners=new Set<()=>void>()
const key=(scope:string)=>'ievx:shop-cart:v1:'+scope
export function decodeCart(raw:string):ShopCart{
 const result:ShopCart=Object.create(null)
 try{const value=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))return result
 for(const [slug,lines] of Object.entries(value).slice(0,50)){
  if(!/^[a-zA-Z0-9-]{1,128}$/.test(slug)||!lines||typeof lines!=='object'||Array.isArray(lines))continue
  const basket:Basket=Object.create(null)
  for(const [id,n] of Object.entries(lines)){if(!/^[a-zA-Z0-9_-]{8,128}$/.test(id)||typeof n!=='number'||!Number.isSafeInteger(n)||n<1||n>20)continue
   for(let i=0;i<n&&canAddBasketUnit(basket,id,20);i++)basket[id]=(basket[id]??0)+1
  }
  if(Object.keys(basket).length)result[slug]=basket
 }
 }catch{}return result
}
function read(scope:string):ShopCart{
 if(typeof window==='undefined'||!scope)return emptyCart
 let raw='{}';try{raw=localStorage.getItem(key(scope))??'{}'}catch{return cache.get(scope)?.value??emptyCart}
 const old=cache.get(scope);if(old?.raw===raw)return old.value
 const value=decodeCart(raw);cache.set(scope,{raw,value});return value
}
function subscribe(fn:()=>void){listeners.add(fn);const changed=(event:StorageEvent)=>{if(!event.key||event.key.startsWith('ievx:shop-cart:v1:'))fn()};window.addEventListener('storage',changed);return()=>{listeners.delete(fn);window.removeEventListener('storage',changed)}}
export function updateShopBasket(scope:string,slug:string,next:Basket|((previous:Basket)=>Basket)){
 if(!scope||!/^[a-zA-Z0-9-]{1,128}$/.test(slug))return false
 const current=read(scope);const previous=current[slug]??empty
 const proposed=typeof next==='function'?next(previous):next
 if(proposed===previous)return false
 const merged={...current,[slug]:proposed};if(!Object.keys(proposed).length)delete merged[slug]
 const raw=JSON.stringify(merged);const value=decodeCart(raw);cache.set(scope,{raw,value})
 try{localStorage.setItem(key(scope),raw)}catch{/* in-memory fallback */}
 listeners.forEach(fn=>fn());return true
}
export function useShopCart(scope:string){return useSyncExternalStore(subscribe,()=>read(scope),()=>emptyCart)}
export function useShopBasket(scope:string,slug:string){const cart=useShopCart(scope);return [cart[slug]??empty,(next:Basket|((p:Basket)=>Basket))=>updateShopBasket(scope,slug,next)] as const}
export function countCart(cart:ShopCart){return Object.values(cart).reduce((sum,basket)=>sum+basketSelection(basket).reduce((n,line)=>n+line.quantity,0),0)}

export function mergeGuestBasket(previous:Basket,guest:Basket):Basket{
 const next={...previous}
 for(const [id,quantity] of Object.entries(guest)){
  if(!/^[a-zA-Z0-9_-]{8,128}$/.test(id)||!Number.isSafeInteger(quantity)||quantity<1||quantity>20)continue
  while((next[id]??0)<quantity&&canAddBasketUnit(next,id,20))next[id]=(next[id]??0)+1
 }
 return next
}

/** Only invoked after explicit opt-in from a successful shopping sign-in. */
export function copyGuestCartToAccount(userId:string){
 if(!userId||typeof window==='undefined')return
 const scope='user:'+userId
 for(const [slug,basket] of Object.entries(read('guest'))){
  const existing=read(scope)
  if(!existing[slug]&&Object.keys(existing).length>=50)continue
  updateShopBasket(scope,slug,previous=>mergeGuestBasket(previous,basket))
 }
}
