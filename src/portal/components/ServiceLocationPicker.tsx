'use client'
import {useEffect,useRef,useState} from 'react'
import {LocateFixed,MapPin,Search} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {api} from '../api'
import {VenueMapPicker} from './VenueMapPicker'
import {countryLabel} from '../lib/global-locations'
import {GHANA_REGIONS} from '@/server/service-area-catalogue-policy'
export type ServiceLocation={id:string;name:string;region:string}
type Pin={latitude:number;longitude:number}
type Props={value:string;selected:ServiceLocation|null;onChange:(name:string,area:ServiceLocation|null)=>void;disabled?:boolean;allowMissing?:boolean;country?:string}
export function ServiceLocationPicker({value,selected,onChange,disabled=false,allowMissing=false,country='GH'}:Props){
 const [region,setRegion]=useState(''),[items,setItems]=useState<ServiceLocation[]>([]),[loading,setLoading]=useState(false),[notice,setNotice]=useState(''),[mapOpen,setMapOpen]=useState(false),[pin,setPin]=useState<Pin|null>(null),[positionMode,setPositionMode]=useState(false),[attested,setAttested]=useState(false),[requested,setRequested]=useState(false)
 const generation=useRef(0),mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++}},[])
 useEffect(()=>{
  if(positionMode)return
  if(selected||value.trim().length<2){setItems([]);setLoading(false);return}
  const token=++generation.current
  setLoading(true);setItems([]);setNotice('')
  const timer=setTimeout(()=>{api.get<{items:ServiceLocation[]}>('/service-areas?'+new URLSearchParams({q:value.trim(),region,includePublic:'1',country})).then(r=>{if(mounted.current&&token===generation.current)setItems(r.items)}).catch(e=>{if(mounted.current&&token===generation.current)setNotice(e instanceof Error?e.message:'Location search unavailable.')}).finally(()=>{if(mounted.current&&token===generation.current)setLoading(false)})},350)
  return()=>{clearTimeout(timer)}
 },[value,region,selected,positionMode,country])
 const change=(v:string)=>{generation.current++;setPositionMode(false);setItems([]);setNotice('');setRequested(false);setAttested(false);onChange(v,null)}
 async function lookup(lat:number,lng:number){
  if(!mounted.current)return
  const token=++generation.current
  const next={latitude:Math.round(lat*100)/100,longitude:Math.round(lng*100)/100}
  setPositionMode(true);setPin(next);if(selected)onChange(value,null);setItems([]);setNotice('');setLoading(true);setMapOpen(false);setRequested(false);setAttested(false)
  try{const r=await api.post<{items:ServiceLocation[]}>('/service-areas',country==='GH'?next:{...next,country});if(mounted.current&&token===generation.current){setItems(r.items);setNotice(r.items.length?'Select the public community that matches your location.':'No nearby mapped community. Enter its public name and region.')}}catch(e){if(mounted.current&&token===generation.current)setNotice(e instanceof Error?e.message:'Location lookup failed. Enter a community manually.')}finally{if(mounted.current&&token===generation.current)setLoading(false)}
 }
 function gps(){
  if(!navigator.geolocation){setNotice('Location access unavailable. Choose a map pin or type your community.');return}
  const token=++generation.current
  setLoading(true);setNotice('')
  navigator.geolocation.getCurrentPosition(p=>{if(mounted.current&&token===generation.current)void lookup(p.coords.latitude,p.coords.longitude)},()=>{if(mounted.current&&token===generation.current){setLoading(false);setNotice('Location permission denied or unavailable. Choose a map pin or type your community.')}},{enableHighAccuracy:false,timeout:12000,maximumAge:60000})
 }
 function pick(a:ServiceLocation){generation.current++;setPin(null);setPositionMode(false);setItems([]);setNotice('');setLoading(false);onChange(a.name,a)}
 async function request(){
  const token=++generation.current;setLoading(true);setNotice('')
  try{const r=await api.post<{status:string}>('/service-areas/requests',{name:value.trim(),region,latitude:pin?.latitude??null,longitude:pin?.longitude??null,attested:true});if(mounted.current&&token===generation.current){setRequested(true);setNotice(r.status==='PREVIOUSLY_REVIEWED'?'This locality has already been reviewed. Contact support if its status is incorrect.':r.status==='ALREADY_AVAILABLE'?'This locality already exists. Search again to select it.':'Location submitted for review. You may continue with manual registration.')}}catch(e){if(mounted.current&&token===generation.current)setNotice(e instanceof Error?e.message:'Could not submit location.')}finally{if(mounted.current&&token===generation.current)setLoading(false)}
 }
 return <div className="space-y-2"><Label>Community / town</Label><div className="relative"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"/><Input aria-label="Community name" className="pl-9" value={value} maxLength={100} disabled={disabled} onChange={e=>change(e.target.value)} placeholder={country==='GH'?'Start typing, e.g. Ashaiman':'Start typing a town or city'} autoComplete="off"/></div>
 <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={disabled||loading} onClick={gps}><LocateFixed className="mr-1 size-4"/>Use current location</Button><Button type="button" variant="outline" size="sm" disabled={disabled||loading} onClick={()=>setMapOpen(v=>!v)}><MapPin className="mr-1 size-4"/>{mapOpen?'Hide map':'Choose on map'}</Button></div>
 {country==='GH'&&<select aria-label="Filter by region" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={region} disabled={disabled||loading} onChange={e=>{generation.current++;setRegion(e.target.value);setPositionMode(false);setItems([]);setNotice('');setAttested(false);setRequested(false);if(selected)onChange(value,null)}}><option value="">All regions</option>{GHANA_REGIONS.map(r=><option key={r}>{r}</option>)}</select>}
 {mapOpen&&<VenueMapPicker initialPin={null} country={country} region={region} communityMode onPick={p=>void lookup(p.lat,p.lng)} onCancel={()=>setMapOpen(false)}/>}
 {selected&&<p className="rounded-md border border-primary/30 bg-primary/5 p-2 text-sm">Selected: {selected.name}, {selected.region}</p>}
 {loading&&<p role="status" className="text-xs text-muted-foreground">Searching locations…</p>}
 {!loading&&items.length>0&&<div className="max-h-60 overflow-y-auto rounded-lg border bg-popover text-popover-foreground" aria-label="Suggested communities">{items.map(a=><button key={a.id} type="button" disabled={disabled} onClick={()=>pick(a)} className="flex w-full items-center gap-2 border-b p-3 text-left last:border-0 hover:bg-muted focus-visible:bg-muted"><MapPin className="size-4 shrink-0 text-primary"/><span className="min-w-0"><span className="block text-sm font-medium">{a.name}</span><span className="block text-xs text-muted-foreground">{a.region}, {countryLabel(country)}</span></span></button>)}</div>}
 {!selected&&!loading&&value.trim().length>=2&&!items.length&&!notice&&<p className="text-xs text-muted-foreground">No matching community found. Check spelling, use GPS or enter the missing locality manually.</p>}
 {country==='GH'&&allowMissing&&!selected&&value.trim().length>=2&&<div className="space-y-2 rounded-lg border border-dashed p-2">{pin&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Approximate map reference attached</span><Button type="button" size="sm" variant="ghost" onClick={()=>{setPin(null);setPositionMode(false)}}>Remove pin</Button></div>}<p className="text-xs text-muted-foreground">Not on the map? You can keep the name manually and request a public community anchor. Unreviewed locations do not appear in proximity results yet.</p><label className="flex gap-2 text-xs"><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)}/>This is a public locality, not a private home or address.</label><Button type="button" size="sm" variant="outline" disabled={disabled||loading||requested||!region||!attested} onClick={()=>void request()}>Request missing location</Button></div>}
 {country!=='GH'&&<p className="text-xs text-muted-foreground">Public city/town suggestions are available for private registration. If your locality is missing, keep its name manually. Nearby provider discovery is not yet enabled outside Ghana.</p>}
 {notice&&<p role="status" className="text-xs text-muted-foreground">{notice}</p>}
 <p className="text-[11px] text-muted-foreground">Public place data: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer" className="underline">GeoNames (CC BY 4.0)</a>. GPS is rounded before lookup; no live position is published.</p></div>
}
