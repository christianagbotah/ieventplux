'use client'
import {useEffect,useRef,useState} from 'react'
import {Button} from '@/components/ui/button'
import {useConfirm} from '@/components/ui/confirm-dialog-provider'
import {api} from '../api'
import {usePortal} from '../store'
import {testCheckoutStatus,testCheckoutUrl,testCheckoutVerified,testCheckoutLabel,type TestCheckoutStatus} from '../../../mobile/src/lib/marketplace-test-checkout'
export function MarketplaceTestCheckout({id,owner}:{id:string;owner:string}){
 const [data,setData]=useState<TestCheckoutStatus|null>(null),[url,setUrl]=useState<string|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[revision,setRevision]=useState(0)
 const alive=useRef(false),lock=useRef(false),generation=useRef(0),confirm=useConfirm()
 const path='/marketplace/requests/'+encodeURIComponent(id)+'/sandbox-certification'
 useEffect(()=>{
  alive.current=true;const rev=++generation.current
  const load=()=>void api.get<unknown>(path+'?expectedUserId='+encodeURIComponent(owner)).then(raw=>{if(alive.current&&rev===generation.current)setData(testCheckoutStatus(raw))}).catch(()=>{if(alive.current&&rev===generation.current)setData(null)})
  const hide=()=>{if(document.hidden){setUrl(null);generation.current++}else setRevision(v=>v+1)}
  load();document.addEventListener('visibilitychange',hide)
  return()=>{alive.current=false;generation.current++;document.removeEventListener('visibilitychange',hide)}
 },[id,owner,revision])
 const act=async(action:'INITIALIZE'|'VERIFY')=>{
  if(!data||lock.current||document.hidden||usePortal.getState().user?.id!==owner||!(action==='INITIALIZE'?data.canInitialize:data.canVerify))return
  lock.current=true;setBusy(true);setMessage('');setUrl(null);const rev=generation.current
  const current=()=>alive.current&&rev===generation.current&&!document.hidden&&usePortal.getState().user?.id===owner
  try{
   if(action==='INITIALIZE'&&!await confirm({title:'Open Paystack test checkout?',description:'Test amount GHS '+(data.totalMinor/100).toFixed(2)+'. Use only provider test payment details. No real payment, order, fulfilment or settlement is authorized.',confirmLabel:'Prepare test checkout'}))return
   if(!current())return
   const raw=await api.post<unknown>(path,{action,expectedUserId:owner,expectedTotalMinor:data.totalMinor,acknowledgeTest:action==='INITIALIZE'})
   if(!current())return
   if(action==='INITIALIZE'){const link=testCheckoutUrl(raw);if(!link)throw Error('Invalid test checkout response.');setUrl(link);setMessage('Test checkout prepared. Open the secure provider page.')}
   else{if(!testCheckoutVerified(raw))throw Error('Collection verification incomplete.');setMessage('Test collection verified. Settlement and fulfilment remain disabled.')}
  }catch{if(current())setMessage('Test checkout not confirmed. Refresh status before taking another action.')}
  finally{lock.current=false;if(alive.current){setBusy(false);setRevision(v=>v+1)}}
 }
 if(!data)return null
 return <section className="space-y-2 rounded-xl border p-3" aria-label="Private payment certification"><h3 className="font-semibold">Private Paystack certification</h3><p className="text-xs text-muted-foreground">TEST ONLY · GHS {(data.totalMinor/100).toFixed(2)}. No real sale or settlement.</p><p className="text-sm">{testCheckoutLabel(data.state)}</p><div className="flex flex-wrap gap-2">{data.canInitialize&&!url&&<Button size="sm" disabled={busy} onClick={()=>void act('INITIALIZE')}>Prepare test checkout</Button>}{data.canInitialize&&url&&<a className="rounded-lg border px-3 py-2 text-sm font-medium" href={url} target="_blank" rel="noopener noreferrer">Open Paystack test checkout</a>}{data.canVerify&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void act('VERIFY')}>Verify test collection</Button>}<Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setUrl(null);setRevision(v=>v+1)}}>Refresh test status</Button></div>{message&&<p role="status" className="text-xs text-muted-foreground">{message}</p>}</section>
}
