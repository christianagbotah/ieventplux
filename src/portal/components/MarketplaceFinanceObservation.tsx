'use client'
import {useEffect,useRef,useState} from 'react'
import {api} from '../api'
import {usePortal} from '../store'
import {Button} from '@/components/ui/button'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
type Evidence={available:true;reference:string;totalMinor:number;currency:'GHS';environment:'test';allocationVerified:false;settlementVerified:false;fulfillmentEnabled:false}
const path='/admin/marketplace-finance-observation'
function validEvidence(raw:unknown):raw is Evidence{
 if(!raw||typeof raw!=='object')return false
 const r=raw as Evidence
 return r.available===true&&r.environment==='test'&&r.currency==='GHS'&&typeof r.reference==='string'&&/^TEST-MARKET-[a-f0-9]{64}$/.test(r.reference)&&Number.isSafeInteger(r.totalMinor)&&r.totalMinor>0&&r.allocationVerified===false&&r.settlementVerified===false&&r.fulfillmentEnabled===false
}
export function MarketplaceFinanceObservation(){
 const owner=usePortal(s=>s.user?.id)
 const [data,setData]=useState<Evidence|null>(null),[id,setId]=useState(''),[kind,setKind]=useState<'OBSERVE_SETTLEMENT'|'OBSERVE_REFUND'>('OBSERVE_SETTLEMENT'),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0)
 const generation=useRef(0),lock=useRef(false),confirm=useConfirm()
 useEffect(()=>{
  const rev=++generation.current;setData(null);setNotice('');setId('')
  if(owner)void api.get<unknown>(path+'?expectedUserId='+encodeURIComponent(owner)).then(raw=>{if(rev===generation.current&&validEvidence(raw))setData(raw)}).catch(()=>{})
  return()=>{generation.current++}
 },[owner,refresh])
 const observe=async()=>{
  if(!data||!owner||lock.current||document.hidden||usePortal.getState().user?.id!==owner||!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id)))return
  lock.current=true;setBusy(true);setNotice('');const rev=generation.current
  const current=()=>rev===generation.current&&!document.hidden&&usePortal.getState().user?.id===owner
  try{
   if(!await confirm({title:'Inspect test payment evidence?',description:'Read the existing provider record only. No refund, settlement, order or financial mutation will be submitted.',confirmLabel:'Inspect test evidence'})||!current())return
   const result=await api.post<{reference:string;environment:string;fulfillmentEnabled:boolean;observation:Record<string,unknown>}>(path,{action:kind,expectedUserId:owner,expectedReference:data.reference,confirmTestOnly:true,observationId:id})
   if(!current())return
   if(result.reference!==data.reference||result.environment!=='test'||result.fulfillmentEnabled!==false)throw Error('Observation identity mismatch.')
   const o=result.observation
   if(kind==='OBSERVE_SETTLEMENT'&&o.allocationVerified===false&&o.settlementVerified===false&&o.bankReceiptVerified===false&&['TEST_TRANSACTION_LISTED','TEST_TRANSACTION_NOT_LISTED'].includes(String(o.membership)))setNotice((o.membership==='TEST_TRANSACTION_LISTED'?'Transaction listed in test batch.':'Transaction not listed in inspected test batch.')+' Allocation, bank receipt and settlement remain unverified.')
   else if(kind==='OBSERVE_REFUND'&&o.customerReceiptVerified===false&&o.splitReversalVerified===false&&o.ledgerMutation===false&&['pending','processing','needs-attention','failed','processed'].includes(String(o.status)))setNotice('Existing test refund: '+String(o.status)+'. Customer receipt and split reversal remain unverified.')
   else throw Error('Observation not confirmed.')
  }catch{if(current())setNotice('Observation not confirmed. Confirm your current password in Profile → Security and review the provider record.')}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="min-w-0 space-y-2 rounded-xl border p-3"><h3 className="font-semibold">Marketplace purchase reconciliation</h3><p className="text-xs text-muted-foreground">Read-only inspection of the operator-selected test purchase. No commercial settlement or fulfilment.</p>{data?<><p className="break-all text-xs">{data.reference}</p><p className="text-sm">Test purchase · GHS {(data.totalMinor/100).toFixed(2)}</p><label className="block text-sm">Evidence type<select className="block w-full min-w-0 rounded-lg border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value==='OBSERVE_REFUND'?'OBSERVE_REFUND':'OBSERVE_SETTLEMENT');setId('')}} disabled={busy}><option value="OBSERVE_SETTLEMENT">Test settlement batch</option><option value="OBSERVE_REFUND">Existing test refund</option></select></label><label className="block text-sm">Numeric provider ID<input className="block w-full rounded-lg border bg-background p-2" inputMode="numeric" maxLength={16} value={id} disabled={busy} onChange={e=>setId(e.target.value.replace(/[^0-9]/g,''))}/></label><Button size="sm" disabled={busy||!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id))} onClick={()=>void observe()}>Inspect test evidence</Button></>:<p className="text-xs text-muted-foreground">No scoped verified marketplace test collection available.</p>}<Button size="sm" variant="outline" disabled={busy} onClick={()=>setRefresh(v=>v+1)}>Refresh evidence</Button>{notice&&<p role="status" className="text-sm">{notice}</p>}</section>
}
