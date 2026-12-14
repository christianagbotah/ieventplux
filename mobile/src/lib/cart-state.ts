import {canAddBasketUnit} from './marketplace-basket'
export type Basket=Record<string,number>
export type Cart=Record<string,Basket>
export const emptyBasket:Basket=Object.freeze({})
export const emptyCart:Cart=Object.freeze({})
const validSlug=(slug:string)=>/^[a-zA-Z0-9-]{1,128}$/.test(slug)&&!['constructor','prototype','__proto__'].includes(slug)
const validId=(id:string)=>/^[a-zA-Z0-9_-]{8,128}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id)
export function decodeCart(raw:string|null):Cart{
 const result:Cart=Object.create(null)
 const value:unknown=JSON.parse(raw??'{}')
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid saved cart.')
 for(const [slug,lines] of Object.entries(value).slice(0,50)){
  if(!validSlug(slug)||!lines||typeof lines!=='object'||Array.isArray(lines))continue
  const basket:Basket=Object.create(null)
  for(const [id,n] of Object.entries(lines)){
   if(!validId(id)||typeof n!=='number'||!Number.isSafeInteger(n)||n<1||n>20)continue
   for(let i=0;i<n&&canAddBasketUnit(basket,id,20);i++)basket[id]=(basket[id]??0)+1
  }
  if(Object.keys(basket).length)result[slug]=basket
 }
 return result
}
/** Only mutate the specified seller. Reject invalid edits without silently
 * truncating other baskets or claiming an unsuccessful add. */
export function replaceSellerBasket(current:Cart,slug:string,next:Basket|((previous:Basket)=>Basket)):Cart|null{
 if(!validSlug(slug))return null
 const previous=Object.hasOwn(current,slug)?(current[slug]??emptyBasket):emptyBasket
 const proposed=typeof next==='function'?next(previous):next
 if(proposed===previous)return null
 const entries=Object.entries(proposed)
 if(entries.length>15||entries.some(([id,n])=>!validId(id)||!Number.isSafeInteger(n)||n<1||n>20)||entries.reduce((n,[,q])=>n+q,0)>50)return null
 if(entries.length&&!Object.hasOwn(current,slug)&&Object.keys(current).length>=50)return null
 const result:Cart=Object.assign(Object.create(null),current)
 if(entries.length)result[slug]=Object.assign(Object.create(null),proposed)
 else delete result[slug]
 return result
}
export function countCart(cart:Cart){return Object.values(cart).reduce((sum,basket)=>sum+Object.values(basket).reduce((n,q)=>n+q,0),0)}
export function nativeCartScope(status:string,userId?:string|null){return userId?'user:'+userId:status==='anonymous'?'guest':''}
