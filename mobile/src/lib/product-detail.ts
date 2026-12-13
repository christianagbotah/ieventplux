/** Shared presentation rules: only seller-supplied media and specifications. */
export function productPhotos(raw:unknown):string[]{
 if(!Array.isArray(raw))return []
 return [...new Set(raw.filter((v):v is string=>typeof v==='string'&&v.length<=2048&& !/[\\\s]/.test(v)&&(/^https:\/\//i.test(v)||/^\/(?!\/)/.test(v))))].slice(0,10)
}
export function productSpecifications(product:{brand?:unknown;category?:unknown;specifications?:unknown}):[string,string][]{
 const rows:[string,string][]=[]
 const append=(key:unknown,value:unknown)=>{if(typeof key==='string'&&typeof value==='string'&&key.trim()&&value.trim()&&!rows.some(([k])=>k.toLowerCase()===key.trim().toLowerCase()))rows.push([key.trim().slice(0,70),value.trim().slice(0,300)])}
 append('Brand',product.brand)
 append('Category',product.category)
 if(product.specifications&&typeof product.specifications==='object'&&!Array.isArray(product.specifications))for(const [k,v] of Object.entries(product.specifications).slice(0,30))append(k,v)
 return rows
}
export const clampProductZoom=(value:number)=>Number.isFinite(value)?Math.min(4,Math.max(1,value)):1
export function nextProductPhoto(index:number,direction:number,total:number){return Math.max(0,Math.min(total-1,index+direction))}
export const laptopSpecificationSuggestions=['Model','Processor','RAM','Storage type','Storage capacity','Display size','Graphics','Operating system','Dimensions','Weight','Condition','Warranty']
