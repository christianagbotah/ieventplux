'use client'
import {useSyncExternalStore} from 'react'
import {basketSelection,canAddBasketUnit} from './marketplace-basket'
import {decodeCart as decodeStoredCart,replaceSellerBasket,emptyBasket as empty,emptyCart,type Basket,type Cart as ShopCart} from '../../../mobile/src/lib/cart-state'
export type {Basket,ShopCart}
const cache=new Map<string,{raw:string;value:ShopCart}>()
const listeners=new Set<()=>void>()
const key=(scope:string)=>'ievx:shop-cart:v1:'+scope
export function decodeCart(raw:string):ShopCart{try{return decodeStoredCart(raw)}catch{return emptyCart}}
function read(scope:string):ShopCart{
 if(typeof window==='undefined'||!scope)return emptyCart
 let raw='{}';try{raw=localStorage.getItem(key(scope))??'{}'}catch{return cache.get(scope)?.value??emptyCart}
 const old=cache.get(scope);if(old?.raw===raw)return old.value
 const value=decodeCart(raw);cache.set(scope,{raw,value});return value
}
function subscribe(fn:()=>void){listeners.add(fn);const changed=(event:StorageEvent)=>{if(!event.key||event.key.startsWith('ievx:shop-cart:v1:'))fn()};window.addEventListener('storage',changed);return()=>{listeners.delete(fn);window.removeEventListener('storage',changed)}}
export function updateShopBasket(scope:string,slug:string,next:Basket|((previous:Basket)=>Basket)){
 if(!scope||!/^[a-zA-Z0-9-]{1,128}$/.test(slug))return false
 let current:ShopCart
 try{current=decodeStoredCart(localStorage.getItem(key(scope)))}catch{return false}
 const value=replaceSellerBasket(current,slug,next);if(!value)return false
 const raw=JSON.stringify(value)
 try{localStorage.setItem(key(scope),raw)}catch{return false}
 cache.set(scope,{raw,value})
 listeners.forEach(fn=>fn());return true
}
export function useShopCart(scope:string){return useSyncExternalStore(subscribe,()=>read(scope),()=>emptyCart)}
export function useShopBasket(scope:string,slug:string){const cart=useShopCart(scope);return [Object.hasOwn(cart,slug)?cart[slug]:empty,(next:Basket|((p:Basket)=>Basket))=>updateShopBasket(scope,slug,next)] as const}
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
