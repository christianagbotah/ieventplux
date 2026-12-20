import {gunzipSync} from 'node:zlib'
import {WORLD_LOCALITY_PARTS} from './data/world-localities'
import {COUNTRIES} from '../portal/lib/venue-countries'
import {localityDistance,localityProjection} from './service-location-catalogue'
type Row=[string,string,string,number,number,number,string[]]
type Place={id:string;name:string;region:string;country:string;latitude:number;longitude:number;population:number;aliases:string[]}
const encoded=new Map<string,string[]>()
for(const part of WORLD_LOCALITY_PARTS)for(const [country,chunk] of part){const chunks=encoded.get(country)??[];chunks.push(chunk);encoded.set(country,chunks)}
const countries=new Map<string,string>(COUNTRIES.map(c=>[c.code,c.name]))
export function isInternationalCountry(value:unknown):value is string{return typeof value==='string'&&value!=='GH'&&countries.has(value)}
const cache=new Map<string,Place[]>()
function getPlaces(country:string){
 if(!isInternationalCountry(country))return []
 const hit=cache.get(country);if(hit){cache.delete(country);cache.set(country,hit);return hit}
 const chunks=encoded.get(country);if(!chunks)return []
 const rows=JSON.parse(gunzipSync(Buffer.from(chunks.join(''),'base64')).toString('utf8')) as Row[]
 const places=rows.map(([id,name,region,latitude,longitude,population,aliases])=>({id:'geo-'+country.toLowerCase()+'-'+id,name,region:region||countries.get(country)||country,country,latitude,longitude,population,aliases}))
 cache.set(country,places)
 if(cache.size>8){const oldest=cache.keys().next().value;if(oldest)cache.delete(oldest)}
 return places
}
const norm=(v:string)=>v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim()
export function searchWorldLocalities(country:string,q:string){
 const query=norm(q);if(query.length<2||query.length>100)return []
 return getPlaces(country).map(a=>{
  const name=norm(a.name),aliases=a.aliases.map(norm)
  const score=name===query?0:name.startsWith(query)?1:aliases.includes(query)?2:aliases.some(x=>x.startsWith(query))?3:name.includes(query)?4:aliases.some(x=>x.includes(query))?5:99
  return {a,score}
 }).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||b.a.population-a.a.population||a.a.name.localeCompare(b.a.name)).slice(0,40).map(x=>localityProjection(x.a))
}
export function parseWorldPin(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid location')
 const {country,latitude,longitude}=raw as Record<string,unknown>
 if(Object.keys(raw).length!==3||!isInternationalCountry(country)||typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||Math.abs(latitude*100-Math.round(latitude*100))>1e-7||Math.abs(longitude*100-Math.round(longitude*100))>1e-7)throw new Error('Choose an approximate public location')
 return {country,latitude,longitude}
}
export function nearestWorldLocalities(pin:ReturnType<typeof parseWorldPin>){
 return getPlaces(pin.country).map(a=>({a,km:localityDistance(pin,a)})).filter(x=>x.km<=25).sort((a,b)=>a.km-b.km||b.a.population-a.a.population).slice(0,8).map(x=>localityProjection(x.a))
}
