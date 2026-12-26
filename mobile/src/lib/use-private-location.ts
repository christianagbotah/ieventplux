import {useCallback,useEffect,useRef,useState} from 'react'
import {freshPrivatePoint,type PrivateLocationAction,type PrivateLocationLease,type PrivateLocationView,type PrecisePoint} from './private-location'
type Transport={write:(body:PrivateLocationAction)=>Promise<PrivateLocationLease|{stopped:true}>;read:()=>Promise<PrivateLocationView>;position:(start:boolean)=>Promise<PrecisePoint>}
export function usePrivateLocation(role:'CUSTOMER'|'PROVIDER',foreground:boolean,transport:Transport){
 const [sharing,setSharing]=useState<PrivateLocationLease|null>(null),[viewing,setViewing]=useState(false),[view,setView]=useState<PrivateLocationView|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[clock,setClock]=useState(Date.now)
 const lease=useRef<PrivateLocationLease|null>(null),active=useRef(true),generation=useRef(0),running=useRef(false),foregroundRef=useRef(foreground),viewRef=useRef(false)
 foregroundRef.current=foreground
 const stopRemote=useCallback(async(sessionId:string)=>{try{await transport.write({action:'STOP',sessionId})}catch{/* Server expiry bounds offline sharing. */}},[transport])
 const stop=useCallback((message='Sharing stopped. If offline, the last fix expires within 60 seconds.')=>{
  generation.current++;const old=lease.current;lease.current=null;viewRef.current=false
  if(old)void stopRemote(old.sessionId)
  if(active.current){setSharing(null);setViewing(false);setView(null);setBusy(false);setNotice(message)}
 },[stopRemote])
 useEffect(()=>{active.current=true;return()=>{active.current=false;generation.current++;viewRef.current=false;const old=lease.current;lease.current=null;if(old)void stopRemote(old.sessionId)}},[stopRemote])
 useEffect(()=>{if(!foreground)stop('Private location closed when you left the foreground.')},[foreground,stop])
 const share=useCallback(async(start:boolean)=>{
  if(role!=='PROVIDER'||!foregroundRef.current||running.current||!start&&!lease.current)return
  const revision=++generation.current,old=lease.current
  running.current=true
  if(start){setBusy(true);setNotice('')}
  try{
   const point=await transport.position(start)
   if(!active.current||!foregroundRef.current||revision!==generation.current)return
   const next=await transport.write(start?{action:'START',consent:true,point}:{action:'HEARTBEAT',sessionId:old!.sessionId,point})
   if(!('sessionId' in next))throw Error('Unexpected sharing response.')
   if(!active.current||!foregroundRef.current||revision!==generation.current){void stopRemote(next.sessionId);return}
   lease.current=next;setSharing(next);setNotice('Only the customer of this enquiry can view your location.')
  }catch(e){if(active.current&&revision===generation.current)stop(e instanceof Error?e.message:'Private location unavailable.')}
  finally{running.current=false;if(active.current&&revision===generation.current)setBusy(false)}
 },[role,transport,stopRemote,stop])
 const read=useCallback(async()=>{
  if(role!=='CUSTOMER'||!foregroundRef.current||!viewRef.current||running.current)return
  const revision=generation.current;running.current=true
  try{const next=await transport.read();if(active.current&&foregroundRef.current&&viewRef.current&&revision===generation.current){setView(next);setClock(Date.now());setNotice(next.point?'Live position received.':'Provider is not currently sharing.')}}
  catch{if(active.current&&revision===generation.current){setView(null);setNotice('Location unavailable. Retry or close the view.')}}
  finally{running.current=false}
 },[role,transport])
 const startViewing=()=>{if(!foregroundRef.current||role!=='CUSTOMER')return;generation.current++;viewRef.current=true;setViewing(true);setView(null);setNotice('Checking shared location…');void read()}
 useEffect(()=>{if(!sharing)return;const timer=setInterval(()=>void share(false),15000);return()=>clearInterval(timer)},[!!sharing,share])
 useEffect(()=>{if(!viewing)return;const timer=setInterval(()=>void read(),5000),clockTimer=setInterval(()=>setClock(Date.now()),1000);return()=>{clearInterval(timer);clearInterval(clockTimer)}},[viewing,read])
 const point=foreground?freshPrivatePoint(view,clock):null
 return {sharing,viewing,point,canEstimateRoad:!!point&&view?.canEstimateRoad===true,landmarks:point?view?.landmarks??[]:[],busy,notice,startSharing:()=>void share(true),startViewing,stop}
}
