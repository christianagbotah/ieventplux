'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {Button} from '@/components/ui/button'
import {Card,CardContent} from '@/components/ui/card'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {Textarea} from '@/components/ui/textarea'
import {api} from '../api'
import {navigate,type Route} from '../router'
import {usePortal} from '../store'
import {PrivateEnquiryLocation} from '../components/PrivateEnquiryLocation'
import {ServiceAppointments} from '../components/ServiceAppointments'
import {nextOrderCursor} from '../../../mobile/src/lib/order-history'
type Enquiry={id:string;providerId:string;description:string;community:string;status:string;quoteMinor:number|null;quoteNote:string|null;quoteExpiresAt:string|null;role:'CUSTOMER'|'PROVIDER';provider:{displayName:string;category:string};customer:{displayName:string}}
type ServiceOption={id:string;category:string;displayName:string;community:string;availability:'AVAILABLE'|'UNCONFIRMED'}
const serviceLabel=(category:string)=>category.toLowerCase().replaceAll('_',' ').replace(/(^| )\w/g,c=>c.toUpperCase())
const money=(n:number)=>'₵'+(n/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})
const amount=(s:string)=>/^\d{1,7}(\.\d{1,2})?$/.test(s)?Math.round(Number(s)*100):0
export default function ServiceEnquiries({route}:{route:Route}){
 const {user,booted}=usePortal()
 if(!booted)return <p className="p-4">Checking your session…</p>
 if(!user)return <main className="p-4"><Button onClick={()=>navigate('/signin')}>Sign in to continue</Button></main>
 return <Workspace key={user.id} route={route} owner={user.id}/>
}
function Workspace({route,owner}:{route:Route;owner:string}){
 const confirm=useConfirm()
 const providerId=route.query.get('provider')||''
 const [options,setOptions]=useState<{anchor:string;items:ServiceOption[]}|null>(null),[serviceId,setServiceId]=useState(''),[optionsError,setOptionsError]=useState(''),[optionReload,setOptionReload]=useState(0)
 const [rows,setRows]=useState<Enquiry[]>([]),[description,setDescription]=useState(''),[community,setCommunity]=useState('')
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(''),[price,setPrice]=useState(''),[note,setNote]=useState('')
 const retry=useRef(new Map<string,string>()),active=useRef(false),generation=useRef(0),lock=useRef(false)
 const [ready,setReady]=useState(false),[error,setError]=useState('')
 const suffix='?expectedUserId='+encodeURIComponent(owner)
 const current=()=>active.current&&usePortal.getState().user?.id===owner
 const [pages,setPages]=useState<string[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null),[pageBusy,setPageBusy]=useState(false)
 const pageRef=useRef<string[]>([]),pageLock=useRef(false)
 const load=useCallback(async(requested?:string[])=>{
  if(pageLock.current)return;pageLock.current=true;setPageBusy(true)
  const rev=++generation.current,target=requested??pageRef.current,before=target.at(-1)??null
  try{const r=await api.get<{items:Enquiry[];hasMore?:boolean;nextCursor?:string|null}>('/service-enquiries'+suffix+'&pageSize=30'+(before?'&before='+encodeURIComponent(before):''));if(current()&&rev===generation.current){const next=nextOrderCursor(r,before);pageRef.current=target;setPages(target);setNextCursor(next);setRows(r.items);setReady(true);setError('')}}
  catch(e){if(current()&&rev===generation.current){setRows([]);setReady(false);setNextCursor(null);setError(e instanceof Error?e.message:'Enquiries unavailable.')}}
  finally{pageLock.current=false;if(current()&&rev===generation.current)setPageBusy(false)}
 },[owner,suffix])
 useEffect(()=>{active.current=true;void load();const refresh=()=>{if(!lock.current&&!document.hidden)void load()};window.addEventListener('ievx:notifications-changed',refresh);const timer=window.setInterval(refresh,15000);return()=>{active.current=false;generation.current++;window.removeEventListener('ievx:notifications-changed',refresh);window.clearInterval(timer)}},[load])
 useEffect(()=>{
  let cancelled=false
  setOptions(null);setServiceId('');setOptionsError('')
  if(!providerId)return
  api.get<{items:ServiceOption[]}>('/service-providers/'+encodeURIComponent(providerId)+'/enquiry-options'+suffix).then(r=>{
   if(!cancelled&&current()){setOptions({anchor:providerId,items:r.items});setServiceId(r.items.some(x=>x.id===providerId)?providerId:'')}
  }).catch(e=>{if(!cancelled&&current())setOptionsError(e instanceof Error?e.message:'Available services could not be loaded.')})
  return()=>{cancelled=true}
 },[providerId,suffix,optionReload])
 const available=options?.anchor===providerId?options.items:[]
 const chosen=available.find(x=>x.id===serviceId)
 async function send(){
  if(lock.current||!current()||!chosen)return;lock.current=true
  const fingerprint=JSON.stringify([chosen.id,description.trim(),community.trim()])
  if(!retry.current.has(fingerprint))retry.current.set(fingerprint,crypto.randomUUID())
  setBusy(true);setMessage('');setError('')
  try{await api.post('/service-enquiries'+suffix,{providerId:chosen.id,description,community,requestKey:retry.current.get(fingerprint)});if(!current())return;retry.current.delete(fingerprint);setDescription('');setCommunity('');navigate('/services/enquiries',{replace:true});await load();if(current())setMessage('Enquiry sent. No booking or payment has been made.')}catch(e){if(current())setError(e instanceof Error?e.message:'Enquiry failed.')}finally{lock.current=false;if(current())setBusy(false)}
 }
 async function decide(id:string,action:string){
  if(lock.current||!current())return;lock.current=true;setBusy(true);setMessage('');setError('')
  const body=action==='QUOTE'?{action,quoteMinor:amount(price),quoteNote:note}:{action}
  try{if(!await confirm({title:action==='QUOTE'?'Send this quotation?':action==='ACCEPT_QUOTE'?'Accept non-binding quotation?':'Confirm enquiry decision?',description:'This changes the enquiry status only. No payment or appointment is created.',confirmLabel:'Confirm'})||!current())return;const r=await api.patch<{item:{id:string}}>('/service-enquiries/'+encodeURIComponent(id)+suffix,body);if(r.item.id!==id)throw Error('Unexpected enquiry response.');if(current()){setSelected('');setPrice('');setNote('');await load();if(current())setMessage('Decision saved. No payment or booking has been made.')}}catch(e){if(current())setError(e instanceof Error?e.message:'Update failed.')}finally{lock.current=false;if(current())setBusy(false)}
 }
 return <main className="mx-auto max-w-5xl space-y-3 px-3 py-3 pb-24 sm:px-5"><div className="rounded-xl bg-emerald-950 p-3 text-white sm:p-5"><p className="text-xs font-bold tracking-widest text-emerald-200">PLUXSERVICES · QUOTATIONS</p><h1 className="mt-1 text-xl font-bold sm:text-2xl">Service enquiries</h1><p className="mt-1 text-sm text-emerald-100">Discuss the scope and review a price privately. Quotes are non-binding and expire after 24 hours.</p><Button className="mt-2 min-h-11" variant="secondary" size="sm" onClick={()=>navigate('/services')}>Find providers</Button></div>
 {message&&<p role="status" className="rounded-xl border p-4 text-sm">{message}</p>}
 {error&&<p role="alert" className="rounded-xl border p-3 text-sm text-destructive">{error}</p>}<>
 {providerId&&<Card className="rounded-2xl"><CardContent className="space-y-2 p-3 sm:p-4"><h2 className="text-lg font-bold">Request a quotation</h2><p className="text-sm text-muted-foreground">Describe the work and general community only. Do not include phone numbers, private addresses, medical information or identity documents.</p><Label htmlFor="enquiry-community">Community</Label><Input id="enquiry-community" maxLength={100} value={community} onChange={e=>setCommunity(e.target.value)}/><Label htmlFor="enquiry-service">Service needed</Label><select id="enquiry-service" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={chosen?.id??''} disabled={busy||!available.length} onChange={e=>setServiceId(e.target.value)}><option value="">{optionsError?'Services unavailable':options?.anchor!==providerId?'Loading available services…':'Select a service'}</option>{available.map(o=><option key={o.id} value={o.id}>{serviceLabel(o.category)} · {o.displayName}</option>)}</select>{optionsError&&<div className="flex flex-wrap items-center gap-2 text-sm"><span role="alert" className="text-destructive">{optionsError}</span><Button size="sm" variant="outline" onClick={()=>setOptionReload(n=>n+1)}>Retry</Button></div>}{options?.anchor===providerId&&!available.length&&<p className="text-sm text-muted-foreground">No eligible services are available for this provider.</p>}{chosen&&<p className="text-xs text-muted-foreground">{chosen.community} · {chosen.availability==='AVAILABLE'?'Available now':'Availability not confirmed; quotations are asynchronous'}</p>}<Label htmlFor="enquiry-description">Describe the work</Label><Textarea id="enquiry-description" maxLength={1000} placeholder="For example, repair a wooden door and replace its hinges" value={description} onChange={e=>setDescription(e.target.value)}/><Button disabled={busy||!chosen||community.trim().length<2||description.trim().length<10} onClick={()=>void send()}>Send private enquiry</Button></CardContent></Card>}
 <h2 className="text-xl font-bold">Incoming and outgoing enquiries</h2>
 {ready&&!rows.length&&<p className="text-sm text-muted-foreground">{pages.length?'No enquiries on this page.':'No enquiries yet.'}</p>}
 {rows.map(r=><Card key={r.id} className="rounded-2xl"><CardContent className="space-y-3 p-5"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{r.role==='CUSTOMER'?r.provider.displayName:r.customer.displayName}</h3><span className="rounded-lg bg-muted px-3 py-1 text-xs">{r.status.replaceAll('_',' ').toLowerCase()}</span></div><p className="text-sm">{r.community} · {r.provider.category.toLowerCase().replaceAll('_',' ')}</p><p className="whitespace-pre-wrap break-words text-sm">{r.description}</p>{r.quoteMinor!==null&&<div className="rounded-xl border bg-muted/40 p-3"><p className="text-xl font-bold">{money(r.quoteMinor)}</p><p className="break-words text-sm">{r.quoteNote}</p><p className="text-xs text-muted-foreground">Quote expiry: {r.quoteExpiresAt?new Date(r.quoteExpiresAt).toLocaleString():'Unknown'} · non-binding</p></div>}
 {r.status==='QUOTE_ACCEPTED'&&<PrivateEnquiryLocation key={owner+':'+r.id} id={r.id} owner={owner} role={r.role}/>}
 {r.role==='PROVIDER'&&r.status==='REQUESTED'&&<>{selected===r.id?<div className="space-y-2"><Label htmlFor={'quote-'+r.id}>Quoted price (₵)</Label><Input id={'quote-'+r.id} inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)} placeholder="150.00"/><Textarea value={note} maxLength={500} onChange={e=>setNote(e.target.value)} placeholder="What this price includes"/><Button disabled={busy||amount(price)<1||amount(price)>100000000||note.trim().length<2} onClick={()=>void decide(r.id,'QUOTE')}>Send quotation</Button></div>:<div className="flex flex-wrap gap-2"><Button onClick={()=>{setSelected(r.id);setPrice('');setNote('')}} disabled={busy}>Prepare quote</Button><Button variant="outline" disabled={busy} onClick={()=>void decide(r.id,'DECLINE')}>Decline enquiry</Button></div>}</>}
 {r.role==='CUSTOMER'&&r.status==='QUOTED'&&<div className="flex flex-wrap gap-2"><Button disabled={busy||!r.quoteExpiresAt||Date.parse(r.quoteExpiresAt)<=Date.now()} onClick={()=>void decide(r.id,'ACCEPT_QUOTE')}>Accept quote (non-binding)</Button><Button variant="outline" disabled={busy} onClick={()=>void decide(r.id,'DECLINE_QUOTE')}>Decline quote</Button></div>}
 {r.role==='CUSTOMER'&&['REQUESTED','QUOTED'].includes(r.status)&&<Button variant="outline" disabled={busy} onClick={()=>void decide(r.id,'WITHDRAW')}>Withdraw enquiry</Button>}
 </CardContent></Card>)}<nav aria-label="Enquiry pages" className="flex flex-wrap items-center gap-2">{pages.length>0&&<Button variant="outline" disabled={pageBusy||busy} onClick={()=>void load(pages.slice(0,-1))}>Newer enquiries</Button>}<span role="status">Page {pages.length+1}</span>{nextCursor&&<Button variant="outline" disabled={pageBusy||busy} onClick={()=>void load([...pages,nextCursor])}>Older enquiries</Button>}{pages.length>0&&<Button variant="ghost" disabled={pageBusy||busy} onClick={()=>void load([])}>Latest enquiries</Button>}</nav><p className="text-xs text-muted-foreground">Appointment choices use accepted quotations on this page.</p><ServiceAppointments key={owner} owner={owner} enquiries={rows}/></>
 </main>
}
