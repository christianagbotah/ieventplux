import {cataloguePrice} from '../../lib/catalogue-price'
type Variant={active:boolean;priceMinor:number;currency:string}
export type PublicCatalogueItem={storeSlug:string;storeName:string;product:{id:string;name:string;images:string[];variants:Variant[]}}
export type PublicCataloguePage={items:PublicCatalogueItem[];nextCursor:string|null}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)
const label=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=240
const safeImage=(v:unknown):v is string=>typeof v==='string'&&v.length<=2048&&(/^https:\/\//i.test(v)||(/^\/(?!\/)/.test(v)&&!v.includes('\\')))
export function parsePublicCatalogue(raw:unknown):PublicCataloguePage{
 if(!record(raw)||!Array.isArray(raw.items)||raw.items.length>24||!(raw.nextCursor===null||typeof raw.nextCursor==='string'&&raw.nextCursor.length>0&&raw.nextCursor.length<=512))throw Error('Invalid catalogue response.')
 const items:PublicCatalogueItem[]=[],ids=new Set<string>()
 for(const row of raw.items){
  if(!record(row)||!identifier(row.storeSlug)||!label(row.storeName)||!record(row.product))throw Error('Invalid catalogue item.')
  const p=row.product
  if(!identifier(p.id)||!label(p.name)||ids.has(p.id)||!Array.isArray(p.images)||!Array.isArray(p.variants)||p.variants.length>24)throw Error('Invalid catalogue item.')
  const variants=p.variants.map((v:unknown)=>{if(!record(v)||typeof v.active!=='boolean'||typeof v.priceMinor!=='number'||!Number.isSafeInteger(v.priceMinor)||v.priceMinor<0||typeof v.currency!=='string'||!/^([A-Z]{3})$/.test(v.currency))throw Error('Invalid catalogue price.');return {active:v.active,priceMinor:v.priceMinor,currency:v.currency}})
  ids.add(p.id);items.push({storeSlug:row.storeSlug,storeName:row.storeName,product:{id:p.id,name:p.name,images:p.images.filter(safeImage).slice(0,1),variants}})
 }
 return {items,nextCursor:raw.nextCursor}
}
export function publicCataloguePrice(item:PublicCatalogueItem){
 const p=cataloguePrice(item.product.variants)
 if(!p)return 'View price'
 const amount=new Intl.NumberFormat('en-GH',{style:'currency',currency:p.currency}).format(p.minor/100)
 return (p.from?'From ':'')+amount
}
export function publicCatalogueHref(item:PublicCatalogueItem){return '#/shop/'+encodeURIComponent(item.storeSlug)+'?product='+encodeURIComponent(item.product.id)}
