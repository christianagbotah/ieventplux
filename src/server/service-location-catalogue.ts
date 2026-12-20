import {gunzipSync} from 'node:zlib'
import {GAZETTEER_GZIP_BASE64} from './data/ghana-public-localities'
const data=JSON.parse(gunzipSync(Buffer.from(GAZETTEER_GZIP_BASE64,'base64')).toString('utf8')) as [string,string,string,number,number,number,string[]][]
export type PublicLocality={id:string;name:string;region:string;country:'GH';latitude:number;longitude:number;population:number;aliases:string[]}
const entries:PublicLocality[]=data.map(row=>{const [id,name,region,latitude,longitude,population,aliases]=row;return {id:'geo-gh-'+id,name,region,country:'GH',latitude,longitude,population,aliases}})
const byId=new Map(entries.map(a=>[a.id,a]))
export const localityKey=(a:{name:string;region:string})=>a.region+'|'+a.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim()
const normalize=(v:string)=>v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim()
const searchable=entries.map(a=>({a,name:normalize(a.name),aliases:a.aliases.map(normalize)}))
export const publicLocality=(id:string)=>byId.get(id)
export function searchPublicLocalities(q:string,region='',limit=30){
 const query=normalize(q)
 if(query.length<2)return []
 return searchable.filter(({a})=>!region||a.region===region).map(({a,name,aliases})=>{
  const score=name===query?0:name.startsWith(query)?1:aliases.some(v=>v===query)?2:aliases.some(v=>v.startsWith(query))?3:name.includes(query)?4:aliases.some(v=>v.includes(query))?5:99
  return {a,score}
 }).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||b.a.population-a.a.population||a.a.name.localeCompare(b.a.name)).slice(0,limit).map(x=>x.a)
}
export function coarseGhanaPin(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid location')
 const x=raw as Record<string,unknown>,{latitude,longitude}=x
 if(Object.keys(x).length!==2||typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<4||latitude>12||longitude< -4||longitude>2||Math.abs(latitude*100-Math.round(latitude*100))>1e-7||Math.abs(longitude*100-Math.round(longitude*100))>1e-7)throw new Error('Use an approximate Ghana location')
 return {latitude,longitude}
}
export function localityDistance(a:{latitude:number;longitude:number},b:{latitude:number;longitude:number}){
 const r=(n:number)=>n*Math.PI/180
 const h=Math.sin(r(b.latitude-a.latitude)/2)**2+Math.cos(r(a.latitude))*Math.cos(r(b.latitude))*Math.sin(r(b.longitude-a.longitude)/2)**2
 return 6371*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))))
}
export function nearestPublicLocalities(pin:{latitude:number;longitude:number},limit=8){
 return entries.map(a=>({a,km:localityDistance(pin,a)})).filter(x=>x.km<=10).sort((a,b)=>a.km-b.km||b.a.population-a.a.population).slice(0,limit).map(x=>x.a)
}
export const localityProjection=(a:{id:string;name:string;region:string;country:string})=>({id:a.id,name:a.name,region:a.region,country:a.country})
