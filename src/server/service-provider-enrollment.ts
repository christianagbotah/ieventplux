import {SERVICE_CATEGORIES} from './service-directory-policy'
import {COUNTRIES} from '../portal/lib/venue-countries'
export const OTHER_SERVICE_PREFIX='OTHER:'
export function serviceCategoryLabel(category:string){
 const value=category.startsWith(OTHER_SERVICE_PREFIX)?category.slice(OTHER_SERVICE_PREFIX.length):category.toLowerCase().replaceAll('_',' ')
 return value.replace(/^./,c=>c.toUpperCase())
}
export function parseServiceProviderEnrollment(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid enrollment')
 const x=raw as Record<string,unknown>
 const required=['category','country','community','displayName','serviceDescription']
 if(!required.every(k=>Object.prototype.hasOwnProperty.call(x,k))||Object.keys(x).some(k=>!required.includes(k)&&!['otherCategory','areaId','areaConsent'].includes(k)))throw new Error('Unexpected enrollment fields')
 if(typeof x.country!=='string'||!COUNTRIES.some(c=>c.code===x.country))throw new Error('Select a valid country')
 const field=(v:unknown,min:number,max:number)=>{
  if(typeof v!=='string')throw new Error('Invalid text')
  const t=v.trim()
  if(t.length<min||t.length>max||/[\u0000-\u001f\u007f]/.test(t))throw new Error('Invalid text')
  return t
 }
 let category:string
 if(x.category==='OTHER'){
  const custom=field(x.otherCategory,2,80).normalize('NFKC').replace(/ +/g,' ').toLowerCase()
  if(custom.length>80||!/^\p{L}[\p{L}\p{M}\p{N} &.'’-]*$/u.test(custom))throw new Error('Enter a service category name, not contact information')
  // Match known categories first; an alias must never evade the regulated-category gate.
  const known=SERVICE_CATEGORIES.find(c=>c.id.toLowerCase().replaceAll('_',' ')===custom)
  category=known?.id??OTHER_SERVICE_PREFIX+custom
 }else{
  if(x.otherCategory!==undefined||typeof x.category!=='string'||!SERVICE_CATEGORIES.some(c=>c.id===x.category))throw new Error('Select a service category')
  category=x.category
 }
 if((x.areaId!==undefined||x.areaConsent!==undefined)&&(x.country!=='GH'||typeof x.areaId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(x.areaId)||x.areaConsent!==true))throw new Error('Explicit Ghana service-area consent required')
 return {category,country:x.country,community:field(x.community,2,100),displayName:field(x.displayName,2,100),serviceDescription:field(x.serviceDescription,10,1000),...(typeof x.areaId==='string'?{areaId:x.areaId}:{})}
}
