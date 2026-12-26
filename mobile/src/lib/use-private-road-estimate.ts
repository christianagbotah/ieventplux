import {useEffect,useRef,useState} from 'react'
import {labelRoadEstimate,type PrecisePoint,type RoadEstimate} from './private-location'

type Transport={
 position:()=>Promise<PrecisePoint>
 estimate:(point:PrecisePoint)=>Promise<{estimate:RoadEstimate|null}>
}
export function usePrivateRoadEstimate(enabled:boolean,scope:string,transport:Transport){
 const [value,setValue]=useState<RoadEstimate|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
 const [now,setNow]=useState(Date.now)
 const generation=useRef(0),allowed=useRef(enabled),pending=useRef(false),scopeRef=useRef(scope)
 allowed.current=enabled;scopeRef.current=scope
 useEffect(()=>{
  generation.current++;pending.current=false;setValue(null);setStatus('');setBusy(false)
  return ()=>{generation.current++}
 },[enabled,scope])
 useEffect(()=>{
  if(!enabled||!value)return
  const timer=setTimeout(()=>setNow(Date.now()),Math.max(1,Date.parse(value.expiresAt)-Date.now()+5))
  return ()=>clearTimeout(timer)
 },[enabled,value])
 const request=async()=>{
  if(!allowed.current||pending.current)return
  const token=++generation.current
  const current=()=>allowed.current&&scopeRef.current===scope&&generation.current===token
  pending.current=true;setBusy(true);setStatus('');setValue(null)
  try{
   const point=await transport.position()
   if(!current())return
   const {estimate}=await transport.estimate(point)
   if(!current())return
   setNow(Date.now());setValue(estimate);setStatus(estimate?'':'Road estimate unavailable. Ask again while the provider is sharing.')
  }catch{if(current())setStatus('Could not estimate a route. Check location permission and try again.')}
  finally{if(current()){pending.current=false;setBusy(false)}}
 }
 return {request,busy:enabled&&busy,status:enabled?status:'',label:enabled?labelRoadEstimate(value,now):null}
}
