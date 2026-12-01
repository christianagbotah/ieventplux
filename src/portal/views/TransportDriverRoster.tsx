'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Card,CardContent} from '@/components/ui/card'
import {api} from '../api'
import {navigate} from '../router'
import {usePortal} from '../store'
type Assignment={id:string;state:string;expiresAt:string;isExpired:boolean;role:'OWNER'|'DRIVER';vehicle:{label:string;vehicleClass:string;providerName:string};driver:{displayName:string}|null}
export default function TransportDriverRoster(){
 const {user,booted}=usePortal()
 if(!booted)return <p>Checking session…</p>
 if(!user)return <Button onClick={()=>navigate('/signin')}>Sign in</Button>
 return <Workspace key={user.id} owner={user.id}/>
}
function Workspace({owner}:{owner:string}){
 const [items,setItems]=useState<Assignment[]>([]),[token,setToken]=useState(''),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState('')
 const active=useRef(false),revision=useRef(0),lock=useRef(false)
 const [ready,setReady]=useState(false),[error,setError]=useState('')
 const suffix='?expectedUserId='+encodeURIComponent(owner)
 const current=()=>active.current&&usePortal.getState().user?.id===owner
 const load=useCallback(async()=>{const rev=++revision.current;try{const r=await api.get<{items:Assignment[]}>('/transport-driver-assignments'+suffix);if(current()&&rev===revision.current){setItems(r.items);setReady(true);setError('')}}catch(e){if(current()&&rev===revision.current){setItems([]);setReady(false);setError(e instanceof Error?e.message:'Roster unavailable.')}}},[owner,suffix])
 useEffect(()=>{active.current=true;void load();return()=>{active.current=false;revision.current++}},[load])
 async function accept(){if(!current()||lock.current||!consent||!/^[A-Za-z0-9_-]{32}$/.test(token.trim()))return;lock.current=true;setBusy(true);setError('');setNotice('');try{const r=await api.post<{item:{id:string;state:string}}>('/transport-driver-assignments'+suffix,{token:token.trim(),consent:true});if(!r.item.id||r.item.state!=='ACCEPTED')throw Error('Acceptance not confirmed. Refresh the roster.');if(current()){setToken('');setConsent(false);await load();if(current())setNotice('Private vehicle assignment accepted. No driving authorization has been granted.')}}catch(e){if(current())setError(e instanceof Error?e.message:'Invitation unavailable.')}finally{lock.current=false;if(current())setBusy(false)}}
 async function end(id:string){if(!current()||lock.current||confirm!==id)return;lock.current=true;setBusy(true);setError('');try{const r=await api.patch<{id:string;state:string}>('/transport-driver-assignments/'+encodeURIComponent(id)+suffix,{action:'END'});if(r.id!==id||r.state!=='ENDED')throw Error('End decision not confirmed.');if(current()){setConfirm('');await load();if(current())setNotice('Assignment or invitation ended.')}}catch(e){if(current())setError(e instanceof Error?e.message:'Could not end assignment.')}finally{lock.current=false;if(current())setBusy(false)}}
 return <main className="mx-auto max-w-4xl space-y-3 px-3 py-3 pb-24 sm:px-5"><section className="rounded-xl bg-emerald-950 p-3 text-white sm:p-5"><p className="text-xs font-bold tracking-widest text-emerald-200">PLUXMOVE · PRIVATE ROSTER</p><h1 className="mt-1 text-xl font-bold sm:text-2xl">Driver assignments</h1><p className="mt-1 text-sm text-emerald-100">Manage private fleet invitations and your consented vehicle assignments. Commercial transport and dispatch are not enabled.</p><Button className="mt-2 min-h-11" variant="secondary" size="sm" onClick={()=>navigate('/services/manage')}>My provider profiles</Button></section>
 {notice&&<p role="status" className="rounded-xl border p-4 text-sm">{notice}</p>}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<><Card className="rounded-2xl"><CardContent className="space-y-3 p-5"><h2 className="font-bold">Accept a driver invitation</h2><p className="text-sm text-muted-foreground">Accept only a code personally shared by your fleet owner. Your display name will be visible to that owner, not the public. Ask the owner about the assigned vehicle before accepting.</p><Input type="password" autoComplete="off" aria-label="Private driver invitation code" value={token} onChange={e=>setToken(e.target.value)} maxLength={64} placeholder="Invitation code"/><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I consent to this private roster assignment and understand that it is not a licence or dispatch authorization.</label><Button disabled={busy||!consent||! /^[A-Za-z0-9_-]{32}$/.test(token.trim())} onClick={()=>void accept()}>Accept invitation</Button></CardContent></Card>
 <h2 className="font-bold text-xl">Private assignment history</h2><Button variant="outline" onClick={()=>void load()} disabled={busy}>Refresh</Button>{ready&&!items.length&&<p className="text-sm text-muted-foreground">No assignments yet.</p>}{items.map(r=><Card key={r.id} className="rounded-2xl"><CardContent className="space-y-2 p-4"><h3 className="font-bold">{r.vehicle.label}</h3><p className="text-sm">{r.vehicle.providerName} · {r.role.toLowerCase()} · {r.isExpired?'expired invitation':r.state.toLowerCase()}</p>{r.driver&&<p className="text-sm">Driver: {r.driver.displayName}</p>}{r.state!=='ENDED'&&(confirm===r.id?<div className="flex gap-2"><Button variant="destructive" disabled={busy} onClick={()=>void end(r.id)}>Confirm end</Button><Button variant="outline" onClick={()=>setConfirm('')}>Cancel</Button></div>:<Button variant="outline" disabled={busy} onClick={()=>setConfirm(r.id)}>End assignment or invitation</Button>)}</CardContent></Card> )}</>
 </main>
}
