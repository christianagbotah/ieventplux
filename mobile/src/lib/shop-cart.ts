import {useEffect,useSyncExternalStore} from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {canAddBasketUnit} from './marketplace-basket'
type Basket=Record<string,number>
type Cart=Record<string,Basket>
const empty:Basket=Object.freeze({})
const emptyCart:Cart=Object.freeze({})
const carts=new Map<string,Cart>(), loads=new Map<string,Promise<void>>(), writes=new Map<string,Promise<void>>()
const listeners=new Set<()=>void>()
const key=(scope:string)=>'ievx:shop-cart:v1:'+scope
const notify=()=>listeners.forEach(fn=>fn())
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}}
function decode(raw:string|null):Cart{
 const result:Cart=Object.create(null)
 try{const v=JSON.parse(raw??'{}');if(!v||typeof v!=='object'||Array.isArray(v))return result
 for(const [slug,lines] of Object.entries(v).slice(0,50)){if(!/^[a-zA-Z0-9-]{1,128}$/.test(slug)||!lines||typeof lines!=='object'||Array.isArray(lines))continue
  const basket:Basket=Object.create(null)
  for(const [id,n] of Object.entries(lines)){if(!/^[a-zA-Z0-9_-]{8,128}$/.test(id)||typeof n!=='number'||!Number.isSafeInteger(n)||n<1||n>20)continue
   for(let i=0;i<n&&canAddBasketUnit(basket,id,20);i++)basket[id]=(basket[id]??0)+1
  }if(Object.keys(basket).length)result[slug]=basket
 }
 }catch{}return result
}
function load(scope:string){if(carts.has(scope))return Promise.resolve();const pending=loads.get(scope);if(pending)return pending
 const task=AsyncStorage.getItem(key(scope)).then(raw=>{carts.set(scope,decode(raw))}).catch(()=>{carts.set(scope,emptyCart)}).finally(()=>{loads.delete(scope);notify()});loads.set(scope,task);return task
}
export function useNativeCart(scope:string){
 const cart=useSyncExternalStore(subscribe,()=>carts.get(scope),()=>undefined)
 useEffect(()=>{load(scope)},[scope])
 return {cart:cart??emptyCart,ready:cart!==undefined}
}
export function updateNativeBasket(scope:string,slug:string,next:Basket|((prev:Basket)=>Basket)){
 const current=carts.get(scope);if(!current||!/^[a-zA-Z0-9-]{1,128}$/.test(slug))return false
 const previous=current[slug]??empty,proposed=typeof next==='function'?next(previous):next
 if(proposed===previous)return false
 const merged={...current,[slug]:proposed};if(!Object.keys(proposed).length)delete merged[slug]
 const raw=JSON.stringify(merged);carts.set(scope,decode(raw));notify()
 const task=(writes.get(scope)??Promise.resolve()).then(()=>AsyncStorage.setItem(key(scope),raw)).catch(()=>{})
 writes.set(scope,task);void task.finally(()=>{if(writes.get(scope)===task)writes.delete(scope)})
 return true
}
export function useNativeBasket(scope:string,slug:string){const {cart,ready}=useNativeCart(scope);return [cart[slug]??empty,(next:Basket|((prev:Basket)=>Basket))=>updateNativeBasket(scope,slug,next),ready] as const}
export function countNativeCart(cart:Cart){return Object.values(cart).reduce((sum,basket)=>sum+Object.values(basket).reduce((n,q)=>n+q,0),0)}

export function mergeGuestBasket(previous:Basket,guest:Basket):Basket{
 const next={...previous}
 for(const [id,quantity] of Object.entries(guest)){
  if(!/^[a-zA-Z0-9_-]{8,128}$/.test(id)||!Number.isSafeInteger(quantity)||quantity<1||quantity>20)continue
  while((next[id]??0)<quantity&&canAddBasketUnit(next,id,20))next[id]=(next[id]??0)+1
 }
 return next
}

/** Explicit copy of guest selections, with account separation and idempotent quantities. */
export async function copyGuestCartToAccount(userId:string){
 if(!userId)return
 const scope='user:'+userId
 await Promise.all([load('guest'),load(scope)])
 for(const [slug,basket] of Object.entries(carts.get('guest')??emptyCart)){
  const existing=carts.get(scope)??emptyCart
  if(!existing[slug]&&Object.keys(existing).length>=50)continue
  updateNativeBasket(scope,slug,previous=>mergeGuestBasket(previous,basket))
 }
 await writes.get(scope)
}
