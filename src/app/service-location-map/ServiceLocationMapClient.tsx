'use client'
import {VenueMapPicker} from '@/portal/components/VenueMapPicker'
import {useState} from 'react'

type BridgeWindow=Window&{ReactNativeWebView?:{postMessage:(message:string)=>void}}
export function ServiceLocationMapClient({country}:{country:string}){
 const [notice,setNotice]=useState('')
 const send=(message:object)=>{
  const bridge=(window as BridgeWindow).ReactNativeWebView
  if(!bridge){setNotice('Open this map from the iEventPlux mobile app.');return}
  bridge.postMessage(JSON.stringify(message))
 }
 return <main className="mx-auto max-w-xl space-y-3 p-3">
  <h1 className="text-lg font-bold">Choose your public community</h1>
  <p className="text-sm text-muted-foreground">Pan, zoom and tap the map. Only a rounded public community reference is returned to the app.</p>
  <VenueMapPicker initialPin={null} country={country} communityMode onCancel={()=>send({type:'cancel'})} onPick={p=>{
   const latitude=Math.round(p.lat*100)/100,longitude=Math.round(p.lng*100)/100
   if(country==='GH'&&(latitude<4||latitude>12||longitude< -4||longitude>2)){setNotice('Choose a community in Ghana.');return}
   setNotice('');send({type:'community-pin',latitude,longitude})
  }}/>
  {notice&&<p role="alert" className="text-sm">{notice}</p>}
 </main>
}
