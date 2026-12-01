'use client'
import {subscribeTransportInventory} from '../../../mobile/src/lib/transport-inventory-signal'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Card,CardContent} from '@/components/ui/card'
import {Input} from '@/components/ui/input'
import {usePortal} from '../store'
import {departurePreview} from '../../../mobile/src/lib/departure-preview'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {api} from '../api'
type Route={id:string;label:string;state:string;departureMinute:number;operatingDays:number[];estimatedMinutes:number}
type Vehicle={id:string;label:string;state:string;passengerSeats:number}
type Departure={id:string;routeId:string;vehicleId:string;state:string;departureAt:string;arrivalAt:string;allocatedSeats:number;route:{label:string};vehicle:{label:string;passengerSeats:number}}
const format=(s:string)=>new Date(s).toLocaleString('en-GH',{timeZone:'Africa/Accra'})
export function TransportDeparturePanel({providerId}:{providerId:string}){
 const user=usePortal(s=>s.user);if(!user)return null
 return <Workspace key={user.id+':'+providerId} providerId={providerId} owner={user.id}/>
}
function Workspace({providerId,owner}:{providerId:string;owner:string}){
 const base='/service-providers/'+encodeURIComponent(providerId)
 const [routes,setRoutes]=useState<Route[]>([]),[vehicles,setVehicles]=useState<Vehicle[]>([]),[rows,setRows]=useState<Departure[]>([]),[routeId,setRoute]=useState(''),[vehicleId,setVehicle]=useState(''),[date,setDate]=useState(''),[seats,setSeats]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState('')
 const active=useRef(false),revision=useRef(0),lock=useRef(false)
 const [ready,setReady]=useState(false),[error,setError]=useState('')
 const ask=useConfirm(),suffix='?expectedUserId='+encodeURIComponent(owner)
 const current=()=>active.current&&usePortal.getState().user?.id===owner
 const load=useCallback(async()=>{const rev=++revision.current;try{const [r,v,d]=await Promise.all([api.get<{items:Route[]}>(base+'/transport-routes'+suffix),api.get<{items:Vehicle[]}>(base+'/vehicles'+suffix),api.get<{items:Departure[]}>(base+'/departures'+suffix)]);if(!current()||rev!==revision.current)return false;const nextRoutes=r.items.filter(x=>x.state==='DRAFT'),nextVehicles=v.items.filter(x=>x.state==='DRAFT'&&x.passengerSeats>0);setRoutes(nextRoutes);setVehicles(nextVehicles);setRoute(id=>nextRoutes.some(r=>r.id===id)?id:'');setVehicle(id=>nextVehicles.some(v=>v.id===id)?id:'');setRows(d.items);setReady(true);setError('');return true}catch(e){if(current()&&rev===revision.current){setRoutes([]);setVehicles([]);setRows([]);setReady(false);setError(e instanceof Error?e.message:'Allocation unavailable.')}return false}},[providerId,owner])
 useEffect(()=>{active.current=true;void load();const stop=subscribeTransportInventory(owner,providerId,()=>{setReady(false);void load()});return()=>{active.current=false;revision.current++;stop()}},[load,owner,providerId])
 const vehicle=vehicles.find(v=>v.id===vehicleId),route=routes.find(r=>r.id===routeId),preview=departurePreview(date,seats,route,vehicle),valid=ready&&!!preview.slot
 async function performSave(){if(!current()||lock.current||!valid||!preview.slot||!route||!vehicle)return;lock.current=true;setBusy(true);setError('');setNotice('');try{
 if(!await ask({title:'Allocate this departure?',description:route.label+' · '+vehicle.label+' · '+format(preview.slot.departureAt.toISOString())+' · '+seats+' declared seats. No booking or dispatch.',confirmLabel:'Allocate'})||!current())return;
 const payload={routeId,vehicleId,date,allocatedSeats:Number(seats)}
 const r=await api.post<{item:Departure;bookingEnabled:boolean;dispatchEnabled:boolean}>(base+'/departures'+suffix,payload)
 if(!r.item.id||r.item.routeId!==routeId||r.item.vehicleId!==vehicleId||r.item.allocatedSeats!==payload.allocatedSeats||r.bookingEnabled!==false||r.dispatchEnabled!==false)throw Error('Allocation not confirmed. Refresh the inventory.')
 if(current()){const refreshed=await load();if(current())setNotice(refreshed?'Private allocation saved. No passenger reservation.':'Allocation saved; refresh the list.')}
 }catch(e){if(current())setError(e instanceof Error?e.message:'Allocation failed.')}finally{lock.current=false;if(current()){setBusy(false);}}
 }
 const save=performSave
 async function cancel(id:string){if(!current()||lock.current||confirm!==id)return;lock.current=true;setBusy(true);setError('');try{const r=await api.patch<{id:string;state:string}>(base+'/departures/'+encodeURIComponent(id)+suffix,{action:'CANCEL'});if(r.id!==id||r.state!=='CANCELLED')throw Error('Cancellation not confirmed.');if(current()){setConfirm('');const refreshed=await load();if(current())setNotice(refreshed?'Allocation cancelled.':'Allocation cancelled; refresh the list.')}}catch(e){if(current())setError(e instanceof Error?e.message:'Cancellation failed.')}finally{lock.current=false;if(current())setBusy(false)}}
 return <Card className="rounded-2xl"><CardContent className="space-y-3 p-5"><h3 className="text-lg font-bold">Departure inventory</h3><p className="text-sm text-muted-foreground">Allocate declared seats to a private dated departure. Route times are derived on the server. No passenger bookings, certified capacity or dispatch. Upcoming allocations appear first, followed by up to 100 recent historical records.</p><Button variant="outline" size="sm" disabled={busy} onClick={()=>void load()}>Refresh routes and vehicles</Button><label className="block text-sm font-medium">Saved route<select className="mt-1 h-10 w-full rounded-md border bg-background px-2" value={routeId} onChange={e=>setRoute(e.target.value)}><option value="">Select route</option>{routes.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label><label className="block text-sm font-medium">Fleet vehicle<select className="mt-1 h-10 w-full rounded-md border bg-background px-2" value={vehicleId} onChange={e=>{setVehicle(e.target.value);setSeats('')}}><option value="">Select vehicle</option>{vehicles.map(v=><option key={v.id} value={v.id}>{v.label} · {v.passengerSeats} declared seats</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium">Departure date (Ghana)<Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label className="text-sm font-medium">Allocated seats<Input inputMode="numeric" maxLength={3} value={seats} onChange={e=>setSeats(e.target.value)} placeholder={vehicle?'1–'+vehicle.passengerSeats:'Choose vehicle'}/></label></div>{preview.error&&<p role="alert" className="text-sm text-destructive">{preview.error}</p>}{preview.slot&&<p className="text-sm">{format(preview.slot.departureAt.toISOString())} — {format(preview.slot.arrivalAt.toISOString())}</p>}<Button disabled={busy||!valid} onClick={()=>void save()}>Allocate departure</Button>{rows.map(r=><div key={r.id} className="space-y-2 rounded-xl border p-3"><h4 className="font-bold">{r.route.label} · {r.vehicle.label}</h4><p className="text-sm">{format(r.departureAt)} — {format(r.arrivalAt)}</p><p className="text-sm">{r.allocatedSeats} allocated / {r.vehicle.passengerSeats} declared seats · {r.state.toLowerCase()}</p>{r.state==='DRAFT'&&(confirm===r.id?<div className="flex gap-2"><Button variant="destructive" disabled={busy} onClick={()=>void cancel(r.id)}>Confirm cancellation</Button><Button variant="outline" onClick={()=>setConfirm('')}>Keep allocation</Button></div>:<Button variant="outline" onClick={()=>setConfirm(r.id)}>Cancel allocation</Button>)}</div>)}{notice&&<p role="status" className="text-sm">{notice}</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</CardContent></Card>
}
