'use client'
import {useEffect,useState} from 'react'
import {NearbyCommunityMap} from '@/portal/components/NearbyCommunityMap'
import type {CommunityMapData} from '../../../mobile/src/lib/service-community-map'
export function ServiceDiscoveryMapClient({areaId,category,radiusKm}:{areaId:string;category:string;radiusKm:string}){
 const [map,setMap]=useState<CommunityMapData|null>(null),[error,setError]=useState('')
 useEffect(()=>{
  let live=true;let controller:AbortController|undefined
  async function refresh(){
   controller?.abort();controller=new AbortController()
   const signal=controller.signal
   try{
    const r=await fetch('/api/v1/service-providers/nearby?'+new URLSearchParams({areaId,category,radiusKm}),{cache:'no-store',credentials:'omit',signal})
    if(!r.ok)throw Error('Map temporarily unavailable.')
    const raw=await r.json(),data=raw.data??raw
    if(!data.map)throw Error('Community map is unavailable.')
    if(live&&!signal.aborted){setMap(data.map);setError('')}
   }catch(e){if(live&&!signal.aborted){setMap(null);setError(e instanceof Error?e.message:'Map unavailable.')}}
  }
  void refresh();const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh()},30000)
  return()=>{live=false;controller?.abort();clearInterval(timer)}
 },[areaId,category,radiusKm])
 return <main className="p-2">{map?<NearbyCommunityMap data={map} radius={Number(radiusKm)}/>:<p className="p-4 text-sm" role="status">{error||'Loading nearby community map…'}</p>}</main>
}
