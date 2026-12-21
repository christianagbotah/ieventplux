import type {PrecisePoint,PrivateLocationLandmark} from './private-location'
export const mapWidth=320,mapHeight=220
const metersPerDegree=111_195
const rad=(n:number)=>n*Math.PI/180
const pixelMeters=3000/mapWidth
type Anchor={latitude:number;longitude:number}
type XY={x:number;y:number}
export function privateMapAnchor(point:PrecisePoint):Anchor{
 return {latitude:Math.round(point.latitude*100)/100,longitude:Math.round(point.longitude*100)/100}
}
function project(anchor:Anchor,p:Anchor):XY{
 return {x:mapWidth/2+(p.longitude-anchor.longitude)*metersPerDegree*Math.cos(rad(anchor.latitude))/pixelMeters,y:mapHeight/2-(p.latitude-anchor.latitude)*metersPerDegree/pixelMeters}
}
export function privateMapLayout(point:PrecisePoint,landmarks:PrivateLocationLandmark[],previous?:Anchor|null){
 let anchor=previous??privateMapAnchor(point),marker=project(anchor,point)
 if(marker.x<24||marker.x>mapWidth-24||marker.y<24||marker.y>mapHeight-40){anchor=privateMapAnchor(point);marker=project(anchor,point)}
 const labels:Array<XY&{name:string}>=[]
 for(const p of landmarks.slice(0,12)){
  if(!p||typeof p.name!=='string'||!p.name.trim()||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude))continue
  const xy=project(anchor,p)
  if(xy.x<65||xy.x>mapWidth-65||xy.y<28||xy.y>mapHeight-42||Math.hypot(xy.x-marker.x,xy.y-marker.y)<30||labels.some(l=>Math.abs(l.x-xy.x)<105&&Math.abs(l.y-xy.y)<28))continue
  labels.push({...xy,name:p.name.trim().slice(0,22)})
  if(labels.length===4)break
 }
 return {anchor,marker,labels,accuracyRadius:Math.max(1,Math.min(200,point.accuracy)/pixelMeters),scalePixels:1000/pixelMeters}
}
