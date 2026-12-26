import {parsePrivatePoint} from './enquiry-private-location-policy'
import type {PrecisePoint,RoadEstimate} from '../../mobile/src/lib/private-location'

/** A deployment-local road graph only. Never allow a public routing provider, proxy path or redirects. */
export function localRouteOrigin(value:unknown):string|null{
 if(typeof value!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/?$/.test(value))return null
 try{return new URL(value).origin}catch{return null}
}
export function parseRouteDestination(raw:unknown,now:number){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('An explicit routing request is required.')
 const fields=raw as Record<string,unknown>
 if(Object.keys(fields).length!==2||fields.consent!==true||!Object.hasOwn(fields,'point'))throw Error('An explicit routing request is required.')
 return parsePrivatePoint(fields.point,now)
}
function straightMeters(a:PrecisePoint,b:PrecisePoint){
 const rad=Math.PI/180,dLat=(b.latitude-a.latitude)*rad,dLon=(b.longitude-a.longitude)*rad
 const h=Math.sin(dLat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dLon/2)**2
 return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
const maxBytes=32_768
type FetchRoute=(url:string,init:RequestInit)=>Promise<Response>
export async function requestRoadEstimate(config:unknown,from:PrecisePoint,to:PrecisePoint,fetchRoute:FetchRoute=fetch):Promise<Omit<RoadEstimate,'expiresAt'>|null>{
 const origin=localRouteOrigin(config)
 if(!origin)return null
 const pair=(p:PrecisePoint)=>p.longitude.toFixed(6)+','+p.latitude.toFixed(6)
 const url=origin+'/route/v1/driving/'+pair(from)+';'+pair(to)+'?overview=false&steps=false&alternatives=false&radiuses=100;100'
 try{
  const result=await fetchRoute(url,{method:'GET',signal:AbortSignal.timeout(2000),redirect:'error',cache:'no-store',headers:{Accept:'application/json'}})
  if(!result.ok||!result.body)return null
  const reader=result.body.getReader(),decoder=new TextDecoder()
  let bytes=0,json=''
  try{
   for(;;){
    const {done,value}=await reader.read()
    if(done)break
    bytes+=value.byteLength
    if(bytes>maxBytes){await reader.cancel();return null}
    json+=decoder.decode(value,{stream:true})
   }
  }finally{reader.releaseLock()}
  const data=JSON.parse(json+decoder.decode())
  const route=data?.code==='Ok'&&Array.isArray(data.routes)?data.routes[0]:null
  const distance=route?.distance,duration=route?.duration
  // A 100 m snap at either end is allowed; never substitute straight-line distance.
  if(typeof distance!=='number'||!Number.isFinite(distance)||distance<Math.max(0,straightMeters(from,to)-200)||distance>2_000_000||typeof duration!=='number'||!Number.isFinite(duration)||duration<0||duration>86400||duration*70<distance-1)return null
  return {distanceMeters:Math.round(distance),durationSeconds:Math.round(duration)}
 }catch{return null}
}
