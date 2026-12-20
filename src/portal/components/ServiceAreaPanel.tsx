'use client'
import {useEffect,useState,useRef} from 'react'
import {MapPin} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Card,CardContent} from '@/components/ui/card'
import {api} from '../api'
import {navigate} from '../router'
import {ServicePresencePanel} from './ServicePresencePanel'
import {ServiceLocationPicker,type ServiceLocation as Area} from './ServiceLocationPicker'
type Consent={consentedAt:string;revokedAt:string|null;area:Area&{active:boolean}}
type Result={id:string;displayName:string;community:string;region:string;category:string;proximity:string;availability:string;locationMode?:'CURRENT_COMMUNITY'|'REGISTERED_COMMUNITY'}
export function ServiceAreaPanel({providerId,category='',onLocationChange,resetKey=0,presenceEligible=false}:{providerId?:string;presenceEligible?:boolean;category?:string;onLocationChange?:(name:string)=>void;resetKey?:number}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<Area|null>(null),[consent,setConsent]=useState<Consent|null>(null),[optIn,setOptIn]=useState(false),[items,setItems]=useState<Result[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [radiusKm,setRadiusKm]=useState('25')
 const areaId=selected?.id??''
 const nearbyRevision=useRef(0)
 const [consentLoaded,setConsentLoaded]=useState(!providerId)
 useEffect(()=>{nearbyRevision.current++;setQuery('');setSelected(null);setItems([]);setNotice('');setOptIn(false)},[resetKey])
 const base='/service-providers/'+encodeURIComponent(providerId||'')+'/area'
 useEffect(()=>{if(!providerId)return;let current=true;api.get<{consent:Consent|null}>(base).then(r=>{if(current){setConsent(r.consent);setConsentLoaded(true)}}).catch(e=>{if(current)setNotice(e instanceof Error?e.message:'Consent unavailable.')});return()=>{current=false}},[providerId,base])
 useEffect(()=>{
  if(providerId||!areaId)return
  let live=true
  async function refresh(){
   if(document.visibilityState==='hidden')return
   const token=++nearbyRevision.current
   try{const r=await api.get<{items:Result[]}>('/service-providers/nearby?'+new URLSearchParams({areaId,category,radiusKm}));if(live&&token===nearbyRevision.current){setItems(r.items);setNotice(r.items.length?'Nearby community results refresh every 30 seconds.':'No matching providers near this community yet.')}}catch(e){if(live&&token===nearbyRevision.current){setItems([]);setNotice(e instanceof Error?e.message:'Nearby search unavailable.')}}
  }
  void refresh();const timer=setInterval(()=>void refresh(),30000)
  const visible=()=>{if(document.visibilityState==='visible')void refresh()}
  document.addEventListener('visibilitychange',visible)
  return()=>{live=false;nearbyRevision.current++;clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
 },[providerId,areaId,category,radiusKm])
 async function submit(){
  setBusy(true);setNotice('')
  try{if(providerId){const r=await api.post<{consent:Consent}>(base,{areaId,consent:true});setConsent(r.consent);setOptIn(false);setNotice('Service-area consent saved. You can revoke it at any time.')}else{setItems((await api.get<{items:Result[]}>('/service-providers/nearby?'+new URLSearchParams({areaId,category,radiusKm}))).items);setNotice('Search complete. Results describe community proximity, not a live position.')}}catch(e){setItems([]);setNotice(e instanceof Error?e.message:'Request failed.')}finally{setBusy(false)}
 }
 async function revoke(){
  setBusy(true);setNotice('')
  try{await api.delete(base);setConsent(null);setOptIn(false);setNotice('Proximity consent withdrawn. Your ordinary directory listing is unchanged.')}catch(e){setNotice(e instanceof Error?e.message:'Revocation failed.')}finally{setBusy(false)}
 }
 return <Card className="rounded-2xl"><CardContent className="space-y-3 p-5"><h3 className="flex items-center gap-2 font-bold"><MapPin className="size-5 text-primary"/>{providerId?'Optional service-area visibility':'Explore nearby communities'}</h3><p className="text-sm text-muted-foreground">Choose a public community by name, current location or map pin. Providers appear only with consent; results use registered or explicitly shared current communities, never precise positions.</p>
 {providerId&&consent&&!consent.revokedAt&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><span>Selected: {consent.area.name}, {consent.area.region}{!consent.area.active?' (inactive)':''}</span><Button variant="outline" disabled={busy} onClick={()=>void revoke()}>Withdraw consent</Button></div>}
 <ServiceLocationPicker key={resetKey} value={query} selected={selected} disabled={busy} allowMissing onChange={(name,area)=>{nearbyRevision.current++;setQuery(name);setSelected(area);setOptIn(false);setItems([]);setNotice('');onLocationChange?.(name)}}/>
 {!providerId&&<label className="flex flex-wrap items-center gap-2 text-sm">Approximate search radius<select className="min-h-10 rounded-lg border bg-background px-3" value={radiusKm} onChange={e=>{nearbyRevision.current++;setItems([]);setRadiusKm(e.target.value)}}><option value="5">Within 5 km</option><option value="10">Within 10 km</option><option value="25">Within 25 km</option></select></label>}
 {providerId&&selected&&<><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={optIn} onChange={e=>setOptIn(e.target.checked)}/>Allow my approved profile to appear in approximate community proximity searches.</label><Button disabled={busy||!optIn||!consentLoaded} onClick={()=>void submit()}>Save service-area consent</Button></>}
 {providerId&&<ServicePresencePanel key={consent?.area.id+':'+consent?.consentedAt} providerId={providerId} enabled={presenceEligible&&!!consent&&!consent.revokedAt&&consent.area.active}/>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 {!providerId&&<div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">{items.map(p=><div key={p.id} className="space-y-1.5 rounded-xl border p-3"><h4 className="font-semibold">{p.displayName}</h4><p className="text-sm">{p.category.toLowerCase().replaceAll('_',' ')} · {p.community}, {p.region}</p><p className="text-sm text-muted-foreground">{p.proximity.toLowerCase().replaceAll('_',' ')} {p.locationMode==='CURRENT_COMMUNITY'?'· Current community':''} · {p.availability==='AVAILABLE'?'Recently confirmed available':'Availability unconfirmed'}</p><Button variant="outline" onClick={()=>navigate('/services/enquiries?provider='+encodeURIComponent(p.id))}>Get quote ›</Button></div>)}</div>}
 </CardContent></Card>
}
