'use client'
import {useEffect,useState,useRef} from 'react'
import {MapPin,Bike,Car,Package,Wrench} from 'lucide-react'
import {NearbyCommunityMap} from './NearbyCommunityMap'
import {communityDistanceLabel,nearbyModes,nearbyModeEmpty,type NearbyMode,type CommunityMapData} from '../../../mobile/src/lib/service-community-map'
import {Button} from '@/components/ui/button'
import {Card,CardContent} from '@/components/ui/card'
import {api} from '../api'
import {navigate} from '../router'
import {ServicePresencePanel} from './ServicePresencePanel'
import {ServiceLocationPicker,type ServiceLocation as Area} from './ServiceLocationPicker'
type Consent={consentedAt:string;revokedAt:string|null;area:Area&{active:boolean}}
type Result={id:string;displayName:string;community:string;region:string;category:string;distanceBandKm?:number;proximity:string;availability:string;locationMode?:'CURRENT_COMMUNITY'|'REGISTERED_COMMUNITY'}
export function ServiceAreaPanel({providerId,category='',onLocationChange,resetKey=0,presenceEligible=false}:{providerId?:string;presenceEligible?:boolean;category?:string;onLocationChange?:(name:string,selected:boolean)=>void;resetKey?:number}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<Area|null>(null),[consent,setConsent]=useState<Consent|null>(null),[optIn,setOptIn]=useState(false),[items,setItems]=useState<Result[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [radiusKm,setRadiusKm]=useState('25'),[map,setMap]=useState<CommunityMapData|null>(null)
 const [mode,setMode]=useState<NearbyMode>('AVAILABLE')
 const areaId=selected?.id??''
 const nearbyRevision=useRef(0)
 const [consentLoaded,setConsentLoaded]=useState(!providerId)
 useEffect(()=>{nearbyRevision.current++;setQuery('');setSelected(null);setItems([]);setMap(null);setNotice('');setOptIn(false)},[resetKey])
 const base='/service-providers/'+encodeURIComponent(providerId||'')+'/area'
 useEffect(()=>{if(!providerId)return;let current=true;api.get<{consent:Consent|null}>(base).then(r=>{if(current){setConsent(r.consent);setConsentLoaded(true)}}).catch(e=>{if(current)setNotice(e instanceof Error?e.message:'Consent unavailable.')});return()=>{current=false}},[providerId,base])
 useEffect(()=>{
  if(providerId||!areaId)return
  let live=true
  async function refresh(){
   if(document.visibilityState==='hidden')return
   const token=++nearbyRevision.current
   try{const r=await api.get<{items:Result[];map?:CommunityMapData;mode?:NearbyMode}>('/service-providers/nearby?'+new URLSearchParams({areaId,category,radiusKm,mode}));if(live&&token===nearbyRevision.current){if(r.mode!==mode)throw Error('Availability filter unavailable. Update or retry.');setItems(r.items);setMap(r.map??null);setNotice(r.items.length?'Nearby community results refresh every 30 seconds.':nearbyModeEmpty(mode))}}catch(e){if(live&&token===nearbyRevision.current){setItems([]);setMap(null);setNotice(e instanceof Error?e.message:'Nearby search unavailable.')}}
  }
  void refresh();const timer=setInterval(()=>void refresh(),30000)
  const visible=()=>{if(document.visibilityState==='visible')void refresh()}
  document.addEventListener('visibilitychange',visible)
  return()=>{live=false;nearbyRevision.current++;clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
 },[providerId,areaId,category,radiusKm,mode])
 async function submit(){
  setBusy(true);setNotice('')
  try{if(providerId){const r=await api.post<{consent:Consent}>(base,{areaId,consent:true});setConsent(r.consent);setOptIn(false);setNotice('Service-area consent saved. You can revoke it at any time.')}else{const r=await api.get<{items:Result[];map?:CommunityMapData;mode?:NearbyMode}>('/service-providers/nearby?'+new URLSearchParams({areaId,category,radiusKm,mode}));if(r.mode!==mode)throw Error('Availability filter unavailable. Update or retry.');setItems(r.items);setMap(r.map??null);setNotice('Search complete. Results describe community proximity, not a live position.')}}catch(e){setItems([]);setNotice(e instanceof Error?e.message:'Request failed.')}finally{setBusy(false)}
 }
 async function revoke(){
  setBusy(true);setNotice('')
  try{await api.delete(base);setConsent(null);setOptIn(false);setNotice('Proximity consent withdrawn. Your ordinary directory listing is unchanged.')}catch(e){setNotice(e instanceof Error?e.message:'Revocation failed.')}finally{setBusy(false)}
 }
 return <Card className="rounded-2xl"><CardContent className="space-y-3 p-5"><h3 className="flex items-center gap-2 font-bold"><MapPin className="size-5 text-primary"/>{providerId?'Optional service-area visibility':'Explore nearby communities'}</h3><p className="text-sm text-muted-foreground">Choose a public community by name, current location or map pin. Providers appear only with consent; results use registered or explicitly shared current communities, never precise positions.</p>
 {providerId&&consent&&!consent.revokedAt&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"><span>Selected: {consent.area.name}, {consent.area.region}{!consent.area.active?' (inactive)':''}</span><Button variant="outline" disabled={busy} onClick={()=>void revoke()}>Withdraw consent</Button></div>}
 <ServiceLocationPicker key={resetKey} value={query} selected={selected} disabled={busy} allowMissing onChange={(name,area)=>{nearbyRevision.current++;setQuery(name);setSelected(area);setOptIn(false);setItems([]);setMap(null);setNotice('');onLocationChange?.(name,!!area)}}/>
 {!providerId&&<label className="flex flex-wrap items-center gap-2 text-sm">Approximate search radius<select className="min-h-10 rounded-lg border bg-background px-3" value={radiusKm} onChange={e=>{nearbyRevision.current++;setItems([]);setMap(null);setRadiusKm(e.target.value)}}><option value="5">Within 5 km</option><option value="10">Within 10 km</option><option value="25">Within 25 km</option></select></label>}
 {!providerId&&<label className="flex flex-wrap items-center gap-2 text-sm">Show providers<select className="min-h-10 rounded-lg border bg-background px-3" value={mode} onChange={e=>{nearbyRevision.current++;setItems([]);setMap(null);setNotice('');setMode(e.target.value as NearbyMode)}}>{nearbyModes.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></label>}
 {providerId&&selected&&<><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={optIn} onChange={e=>setOptIn(e.target.checked)}/>Allow my approved profile to appear in approximate community proximity searches.</label><Button disabled={busy||!optIn||!consentLoaded} onClick={()=>void submit()}>Save service-area consent</Button></>}
 {providerId&&<ServicePresencePanel key={consent?.area.id+':'+consent?.consentedAt} providerId={providerId} enabled={presenceEligible&&!!consent&&!consent.revokedAt&&consent.area.active}/>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 {!providerId&&selected&&map&&<NearbyCommunityMap data={map} radius={Number(radiusKm)}/>}
 {!providerId&&selected&&<section className="space-y-2"><div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Nearby providers</h4><span className="text-xs text-muted-foreground">Nearest community band first</span></div>{items.map(p=>{
 const Glyph=/MOTORCYCLE|TRICYCLE/.test(p.category)?Bike:/TAXI|BUS|TROTRO|TRANSPORT/.test(p.category)?Car:/DELIVERY|DISPATCH/.test(p.category)?Package:Wrench
 return <div key={p.id} className="flex items-center gap-3 rounded-xl border bg-card p-3"><div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Glyph className="size-5"/></div><div className="min-w-0 flex-1"><h4 className="font-semibold break-words">{p.displayName}</h4><p className={'text-xs '+(p.availability==='AVAILABLE'?'text-emerald-700 dark:text-emerald-300':'text-muted-foreground')}>{p.availability==='AVAILABLE'?'● Recently confirmed available':'Availability unconfirmed'}</p><p className="text-xs text-muted-foreground">{p.community} · {communityDistanceLabel(p.distanceBandKm)??p.proximity.toLowerCase().replaceAll('_',' ')}{p.locationMode==='CURRENT_COMMUNITY'?' · Current community':''}</p></div><Button variant="outline" size="sm" onClick={()=>navigate('/services/enquiries?provider='+encodeURIComponent(p.id))}>Request quote</Button></div>
 })}</section>}
 </CardContent></Card>
}
