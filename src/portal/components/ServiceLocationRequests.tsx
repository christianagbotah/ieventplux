'use client'
import {useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Card,CardContent} from '@/components/ui/card'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {api} from '../api'
type Request={id:string;name:string;region:string;latitude:number|null;longitude:number|null;createdAt:string}
export function ServiceLocationRequests(){
 const [items,setItems]=useState<Request[]>([]),[selected,setSelected]=useState<Request|null>(null),[lat,setLat]=useState(''),[lon,setLon]=useState(''),[attested,setAttested]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 async function load(){
  setBusy(true);setNotice('')
  try{setItems((await api.get<{items:Request[]}>('/admin/service-areas/requests')).items)}catch(e){setNotice(e instanceof Error?e.message:'Location requests unavailable.')}finally{setBusy(false)}
 }
 useEffect(()=>{void load()},[])
 function select(r:Request){setSelected(r);setLat('');setLon('');setAttested(false);setNotice('')}
 async function review(action:'APPROVE'|'REJECT'){
  if(!selected)return
  setBusy(true);setNotice('')
  try{await api.patch('/admin/service-areas/requests',{id:selected.id,action,...(action==='APPROVE'?{latitude:Number(lat),longitude:Number(lon),attested}:{})});setItems(rows=>rows.filter(r=>r.id!==selected.id));setSelected(null);setLat('');setLon('');setAttested(false);setNotice(action==='APPROVE'?'Public locality approved and now available in search.':'Location request rejected.')}catch(e){setNotice(e instanceof Error?e.message:'Location review failed.')}finally{setBusy(false)}
 }
 return <Card className="rounded-2xl"><CardContent className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Missing location requests</h2><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load()}>Refresh</Button></div><p className="text-sm text-muted-foreground">Review public locality names that users cannot find. Do not approve a household or personal location. Approval requires independently verified public coordinates and elevated Super Admin authorization.</p>
 {!busy&&!items.length&&<p className="text-sm text-muted-foreground">No pending location requests.</p>}
 <div className="max-h-64 space-y-2 overflow-y-auto">{items.map(r=><button key={r.id} type="button" disabled={busy} onClick={()=>select(r)} className={'block w-full rounded-lg border p-3 text-left '+(selected?.id===r.id?'border-primary bg-primary/5':'hover:bg-muted')}><span className="block text-sm font-semibold">{r.name}, {r.region}</span><span className="text-xs text-muted-foreground">{r.latitude!==null?'Approximate pin provided':'No pin provided'} · {new Date(r.createdAt).toLocaleDateString()}</span></button>)}</div>
 {selected&&<div className="space-y-3 rounded-xl border p-3"><p className="font-semibold">Review: {selected.name}, {selected.region}</p>{selected.latitude!==null&&selected.longitude!==null&&<p className="text-xs text-muted-foreground">Submitted approximate reference: {selected.latitude.toFixed(2)}, {selected.longitude.toFixed(2)}. <a className="underline" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(selected.latitude+','+selected.longitude)}>Inspect map</a>. Verify independently before entering the public centroid.</p>}<div className="grid gap-2 sm:grid-cols-2"><div><Label htmlFor="request-lat">Verified public latitude</Label><Input id="request-lat" inputMode="decimal" value={lat} onChange={e=>{setLat(e.target.value);setAttested(false)}}/></div><div><Label htmlFor="request-lon">Verified public longitude</Label><Input id="request-lon" inputMode="decimal" value={lon} onChange={e=>{setLon(e.target.value);setAttested(false)}}/></div></div><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)}/>I independently verified these coordinates identify a public community centre.</label><div className="flex flex-wrap gap-2"><Button disabled={busy||!attested||!lat.trim()||!lon.trim()} onClick={()=>void review('APPROVE')}>Approve public location</Button><Button variant="outline" disabled={busy} onClick={()=>void review('REJECT')}>Reject request</Button><Button variant="ghost" disabled={busy} onClick={()=>setSelected(null)}>Cancel</Button></div></div>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}</CardContent></Card>
}
