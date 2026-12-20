'use client'
import {useEffect,useRef,useState} from 'react'
import {communityMarker,type CommunityMapData} from '../../../mobile/src/lib/service-community-map'
import 'leaflet/dist/leaflet.css'
export function NearbyCommunityMap({data,radius}:{data:CommunityMapData;radius:number}){
 const holder=useRef<HTMLDivElement>(null)
 const [error,setError]=useState('')
 useEffect(()=>{
  let disposed=false,map:import('leaflet').Map|undefined
  setError('')
  void import('leaflet').then(L=>{
   if(disposed||!holder.current)return
   const center:import('leaflet').LatLngExpression=[data.anchor.latitude,data.anchor.longitude]
   map=L.map(holder.current,{scrollWheelZoom:false}).setView(center,12)
   L.tileLayer(process.env.NEXT_PUBLIC_MAP_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION||'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).on('tileerror',()=>{if(!disposed)setError('Map tiles unavailable; community markers and the provider list remain available.')}).addTo(map)
   const ring=L.circle(center,{radius:radius*1000,color:'#087e70',weight:2,dashArray:'6 5',fillOpacity:.08}).addTo(map)
   map.fitBounds(ring.getBounds(),{padding:[12,12],maxZoom:14})
   const marker=L.circleMarker(center,{radius:9,color:'#fff',weight:3,fillColor:'#4285f4',fillOpacity:1}).addTo(map)
   const label=document.createElement('span');label.textContent='Search area: '+data.anchor.name;marker.bindTooltip(label)
   for(const group of data.groups){
    const node=document.createElement('span')
    node.style.cssText='display:flex;align-items:center;justify-content:center;gap:2px;color:#fff;font-size:12px;font-weight:700;background:'+(group.available?'#116b55':'#596b72')+';border:2px solid white;border-radius:18px;min-width:32px;height:32px;box-shadow:0 2px 5px #0004'
    node.textContent=communityMarker(group.categories)+' '+group.count
    const icon=L.divIcon({className:'',html:node,iconSize:[40,32],iconAnchor:[20,16]})
    const popup=document.createElement('div');popup.textContent=group.name+' · '+group.count+' providers · '+group.available+' recently confirmed available'
    L.marker([group.latitude,group.longitude],{icon}).addTo(map).bindPopup(popup)
   }
  }).catch(()=>{if(!disposed)setError('Map unavailable. Use the provider list.')})
  return()=>{disposed=true;map?.remove()}
 },[data,radius])
 return <div className="space-y-2"><div ref={holder} className="relative z-0 h-64 w-full overflow-hidden rounded-xl border bg-muted" aria-label="Map of public service communities"/><p className="text-xs text-muted-foreground">Blue: selected community centre. Markers: approximate public community locations, not live vehicle positions.</p>{error&&<p role="status" className="text-xs text-muted-foreground">{error}</p>}</div>
}
