'use client'
import {useEffect,useState} from 'react'
import {privateMapLayout,privateMapAnchor,mapWidth,mapHeight} from '../../../mobile/src/lib/private-map'
import type {PrecisePoint,PrivateLocationLandmark} from '../../../mobile/src/lib/private-location'
export function PrivateLiveMap({point,landmarks}:{point:PrecisePoint;landmarks:PrivateLocationLandmark[]}){
 const [anchor,setAnchor]=useState(()=>privateMapAnchor(point)),m=privateMapLayout(point,landmarks,anchor)
 useEffect(()=>{if(m.anchor.latitude!==anchor.latitude||m.anchor.longitude!==anchor.longitude)setAnchor(m.anchor)},[m.anchor,anchor])
 return <figure className="space-y-1 rounded-xl border p-2"><svg role="img" aria-label="Private live provider position relative to public community landmarks" viewBox={`0 0 ${mapWidth} ${mapHeight}`} className="h-56 w-full">
 <rect width={320} height={220} rx={8} fill="#edf4f1"/>
 {Array.from({length:7},(_,i)=><line key={'v'+i} x1={i*50+10} y1={0} x2={i*50+10} y2={220} stroke="#d3e1db" strokeWidth={.7}/>)}
 {Array.from({length:5},(_,i)=><line key={'h'+i} x1={0} y1={i*50+10} x2={320} y2={i*50+10} stroke="#d3e1db" strokeWidth={.7}/>)}
 {m.labels.map((l,i)=><g key={i}><circle cx={l.x} cy={l.y} r={3} fill="#526e65"/><text x={l.x} y={l.y-7} textAnchor="middle" fontSize={10} fill="#25453a">{l.name}</text></g>)}
 <circle cx={m.marker.x} cy={m.marker.y} r={m.accuracyRadius} fill="#4285f4" fillOpacity={.2} stroke="#4285f4" strokeWidth={1}/>
 <circle cx={m.marker.x} cy={m.marker.y} r={8} fill="#146b50" stroke="#fff" strokeWidth={2}/>
 <text x={18} y={20} fontSize={12} fontWeight="bold" fill="#25453a">N ↑</text>
 <line x1={15} x2={15+m.scalePixels} y1={203} y2={203} stroke="#25453a" strokeWidth={2}/><text x={15} y={196} fontSize={10} fill="#25453a">1 km</text>
 </svg><figcaption className="text-xs text-muted-foreground">Live marker · public community landmarks · north up. Schematic map, no roads or route ETA. No external map requests.</figcaption></figure>
}
