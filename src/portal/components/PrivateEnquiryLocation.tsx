'use client'
import {PrivateLiveMap} from './PrivateLiveMap'
import {useEffect,useMemo,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {usePrivateRoadEstimate} from '../../../mobile/src/lib/use-private-road-estimate'
import {usePrivateLocation} from '../../../mobile/src/lib/use-private-location'
import {privateMapUrl,type PrivateLocationAction,type PrivateLocationView,type PrivateLocationLease,type PrecisePoint,type RoadEstimate} from '../../../mobile/src/lib/private-location'
function position():Promise<PrecisePoint>{return new Promise((resolve,reject)=>{
 if(!navigator.geolocation){reject(Error('Location access unavailable.'));return}
 navigator.geolocation.getCurrentPosition(p=>resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,capturedAt:p.timestamp}),()=>reject(Error('Location permission denied or unavailable.')),{enableHighAccuracy:true,timeout:15000,maximumAge:0})
})}
export function PrivateEnquiryLocation({id,owner,role}:{id:string;owner:string;role:'CUSTOMER'|'PROVIDER'}){
 const [foreground,setForeground]=useState(()=>typeof document!=='undefined'&&!document.hidden)
 useEffect(()=>{const change=()=>setForeground(!document.hidden);document.addEventListener('visibilitychange',change);return()=>document.removeEventListener('visibilitychange',change)},[])
 const transport=useMemo(()=>{const path='/service-enquiries/'+encodeURIComponent(id)+'/private-location?expectedUserId='+encodeURIComponent(owner);return {read:()=>api.get<PrivateLocationView>(path),write:(body:PrivateLocationAction)=>api.patch<PrivateLocationLease|{stopped:true}>(path,body),position,estimate:(point:PrecisePoint)=>api.post<{estimate:RoadEstimate|null}>(path,{consent:true,point})}},[id,owner])
 const live=usePrivateLocation(role,foreground,transport),p=live.point
 const road=usePrivateRoadEstimate(role==='CUSTOMER'&&foreground&&live.viewing&&live.canEstimateRoad,id+':'+owner,transport)
 return <section className="space-y-2 rounded-lg border p-3"><h4 className="font-semibold">Private live location</h4><p className="text-xs text-muted-foreground">{role==='PROVIDER'?'Share your precise GPS fix only with this enquiry customer. Foreground updates every 15 seconds for up to 15 minutes. Stop anytime. The customer can open a snapshot in an external map or request an in-app road estimate where available.':'View the provider’s location only while they explicitly share it with you. Location sharing is not a booking or dispatch.'}</p>
 {role==='PROVIDER'?(live.sharing?<Button variant="outline" onClick={()=>live.stop()}>Stop sharing</Button>:<Button variant="outline" disabled={live.busy} onClick={live.startSharing}>{live.busy?'Finding location…':'Share my location with this customer'}</Button>):live.viewing?<>{p?<><PrivateLiveMap point={p} landmarks={live.landmarks}/><p className="text-sm">Live fix · ±{Math.ceil(p.accuracy)} m · {new Date(p.capturedAt).toLocaleTimeString()}</p><p className="text-sm tabular-nums">{p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</p>{live.canEstimateRoad&&<div className="space-y-1"><Button variant="outline" disabled={road.busy} onClick={()=>void road.request()}>{road.busy?'Estimating route…':'Estimate drive to my location'}</Button><p className="text-xs text-muted-foreground">Uses your current GPS fix once on iEventPlux’s routing server. Your location is not shared with the provider. Does not include live traffic.</p><p role="status" className="text-sm">{road.label??road.status}</p></div>}<Button asChild variant="outline"><a href={privateMapUrl(p)} target="_blank" rel="noopener noreferrer">Open current fix in Google Maps</a></Button><p className="text-xs text-muted-foreground">Opening Maps sends this location to Google. The map shows a snapshot, not continuous tracking.</p></>:<p className="text-sm">No fresh shared location.</p>}<Button variant="outline" onClick={()=>live.stop('Location view closed.')}>Close location view</Button></>:<Button variant="outline" onClick={live.startViewing}>View shared location</Button>}
 {live.notice&&<p role="status" className="text-xs">{live.notice}</p>}</section>
}
