import {useEffect,useSyncExternalStore} from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {canAddBasketUnit} from './marketplace-basket'
import {decodeCart,replaceSellerBasket,countCart,emptyBasket,emptyCart,type Basket,type Cart} from './cart-state'
const carts=new Map<string,Cart>(),loads=new Map<string,Promise<void>>(),writes=new Map<string,Promise<void>>(),issues=new Map<string,string>()
const listeners=new Set<()=>void>()
const key=(scope:string)=>'ievx:shop-cart:v1:'+scope
const notify=()=>listeners.forEach(fn=>fn())
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}}
function load(scope:string){
 if(!scope||carts.has(scope))return Promise.resolve()
 const pending=loads.get(scope);if(pending)return pending
 const task=AsyncStorage.getItem(key(scope)).then(raw=>{carts.set(scope,decodeCart(raw));issues.delete(scope)}).catch(()=>{issues.set(scope,'Saved cart could not be loaded. Retry before making changes.')}).finally(()=>{loads.delete(scope);notify()})
 loads.set(scope,task);return task
}
function persist(scope:string,value:Cart){
 const raw=JSON.stringify(value)
 const task=(writes.get(scope)??Promise.resolve()).then(()=>AsyncStorage.setItem(key(scope),raw)).then(()=>{if(carts.get(scope)===value)issues.delete(scope)}).catch(()=>{if(carts.get(scope)===value)issues.set(scope,'Cart changes are in memory but could not be saved. Retry before closing the app.')}).finally(()=>notify())
 writes.set(scope,task);void task.finally(()=>{if(writes.get(scope)===task)writes.delete(scope)})
 return task
}
export function retryNativeCart(scope:string){const value=carts.get(scope);return value?persist(scope,value):load(scope)}
export function useNativeCart(scope:string){
 const cart=useSyncExternalStore(subscribe,()=>carts.get(scope),()=>undefined)
 const error=useSyncExternalStore(subscribe,()=>issues.get(scope)??'',()=> '')
 useEffect(()=>{void load(scope)},[scope])
 return {cart:cart??emptyCart,ready:!!scope&&cart!==undefined,error,retry:()=>retryNativeCart(scope)}
}
export function updateNativeBasket(scope:string,slug:string,next:Basket|((prev:Basket)=>Basket)){
 const current=carts.get(scope);if(!scope||!current)return false
 const value=replaceSellerBasket(current,slug,next);if(!value)return false
 carts.set(scope,value);notify();void persist(scope,value);return true
}
export function useNativeBasket(scope:string,slug:string){const {cart,ready}=useNativeCart(scope);return [Object.hasOwn(cart,slug)?(cart[slug]??emptyBasket):emptyBasket,(next:Basket|((prev:Basket)=>Basket))=>updateNativeBasket(scope,slug,next),ready] as const}
export const countNativeCart=countCart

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
