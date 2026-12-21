import {useEffect,useState} from 'react'
import Svg,{Rect,Line,Circle,Text as SvgText,G} from 'react-native-svg'
import {View,Text,StyleSheet} from 'react-native'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {privateMapLayout,mapWidth,mapHeight,privateMapAnchor} from '../lib/private-map'
import type {PrecisePoint,PrivateLocationLandmark} from '../lib/private-location'
export function PrivateLiveMap({point,landmarks}:{point:PrecisePoint;landmarks:PrivateLocationLandmark[]}){
 const s=useAdaptiveStyles(styles),[anchor,setAnchor]=useState(()=>privateMapAnchor(point)),m=privateMapLayout(point,landmarks,anchor)
 useEffect(()=>{if(m.anchor.latitude!==anchor.latitude||m.anchor.longitude!==anchor.longitude)setAnchor(m.anchor)},[m.anchor,anchor])
 return <View style={s.wrap}><Svg width="100%" height={220} viewBox={`0 0 ${mapWidth} ${mapHeight}`} accessibilityLabel="Private live provider position relative to public community landmarks">
 <Rect width={320} height={220} rx={8} fill="#edf4f1"/>
 {Array.from({length:7},(_,i)=><Line key={'v'+i} x1={i*50+10} y1={0} x2={i*50+10} y2={220} stroke="#d3e1db" strokeWidth={.7}/>)}
 {Array.from({length:5},(_,i)=><Line key={'h'+i} x1={0} y1={i*50+10} x2={320} y2={i*50+10} stroke="#d3e1db" strokeWidth={.7}/>)}
 {m.labels.map((l,i)=><G key={i}><Circle cx={l.x} cy={l.y} r={3} fill="#526e65"/><SvgText x={l.x} y={l.y-7} textAnchor="middle" fontSize={10} fill="#25453a">{l.name}</SvgText></G>)}
 <Circle cx={m.marker.x} cy={m.marker.y} r={m.accuracyRadius} fill="#4285f4" fillOpacity={.2} stroke="#4285f4" strokeWidth={1}/>
 <Circle cx={m.marker.x} cy={m.marker.y} r={8} fill="#146b50" stroke="#fff" strokeWidth={2}/>
 <SvgText x={18} y={20} fontSize={12} fontWeight="bold" fill="#25453a">N ↑</SvgText>
 <Line x1={15} x2={15+m.scalePixels} y1={203} y2={203} stroke="#25453a" strokeWidth={2}/><SvgText x={15} y={196} fontSize={10} fill="#25453a">1 km</SvgText>
 </Svg><Text style={s.body}>Live marker · public community landmarks · north up. Schematic map, no roads or route ETA. No external map requests.</Text></View>
}
const styles=StyleSheet.create({wrap:{gap:5,borderWidth:1,borderColor:'#d8e5e0',borderRadius:10,padding:6},body:{fontSize:12,color:'#23473b',lineHeight:17}})
