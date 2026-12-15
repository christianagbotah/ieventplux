'use client'
import {useCallback,useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {MarketplaceFinanceObservation} from './MarketplaceFinanceObservation'
type Mode='DIRECT'|'STORE'|'ORGANIZATION'
type Case={reference:string;createdAt:string;beneficiaryKind:Mode|null;totalMinor:number;platformGrossMinor:number;beneficiaryGrossMinor:number;sandboxAttempt:{checkout:{status:string}|null;collectionEvidence:{allocation:string;verifiedAt:string;amountMinor:number;chargedMinor:number|null;feeMinor:number|null;customerFeeMinor:number|null}|null;_count:{notifications:number}}|null}
type Data={enabled:boolean;webhook:{enabled:boolean;modern:boolean;legacy:boolean};preferredProvider:'PAYSTACK';amountMinor:number;splitAmountMinor:number;splitCommissionMinor:number;items:Case[];recipients:{kind:Mode;id:string;name:string}[];liveEnabled:false}
const money=(minor:number)=>'₵'+(minor/100).toFixed(2)
export function PaymentCertificationConsole(){
 const path='/admin/payment-certification'
 const [data,setData]=useState<Data|null>(null)
 const [mode,setMode]=useState<Mode>('DIRECT')
 const [recipient,setRecipient]=useState('')
 const [confirmed,setConfirmed]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [checkout,setCheckout]=useState('')
 const [notice,setNotice]=useState('')
 const [settlementIds,setSettlementIds]=useState<Record<string,string>>({})
 const [refundIds,setRefundIds]=useState<Record<string,string>>({})
 const load=useCallback(async()=>{try{setData(await api.get<Data>(path))}catch(e){setError(e instanceof Error?e.message:'Certification unavailable.')}},[])
 useEffect(()=>{void load()},[load])
 async function run(action:'INITIALIZE'|'VERIFY'|'OBSERVE_SETTLEMENT'|'OBSERVE_REFUND',caseId:string,selected:Mode,observationId?:string){
  setBusy(true);setError('');setNotice('');setCheckout('')
  try{
   const result=await api.post<{checkoutUrl?:string;collection?:string;allocation?:string;reference:string;settlementObservation?:{membership:'TEST_TRANSACTION_LISTED'|'TEST_TRANSACTION_NOT_LISTED';settlementVerified:false};refundObservation?:{status:string;amountMinor:number;providerProcessed:boolean}}>(path,{action,caseId,mode:selected,confirmTestOnly:confirmed,...(action==='INITIALIZE'&&selected!=='DIRECT'?{beneficiaryId:recipient}:{}),...(action==='OBSERVE_SETTLEMENT'?{settlementId:observationId}:{}),...(action==='OBSERVE_REFUND'?{refundId:observationId}:{})})
   if(result.checkoutUrl)setCheckout(result.checkoutUrl)
   else if(result.refundObservation)setNotice('Test refund: '+result.refundObservation.status+' · '+money(result.refundObservation.amountMinor)+'. Customer receipt and split reversal remain unverified; no ledger changed.')
   else if(result.settlementObservation)setNotice((result.settlementObservation.membership==='TEST_TRANSACTION_LISTED'?'Transaction listed in test settlement batch.':'Transaction not listed in the inspected test batch.')+' Allocation, settlement status and bank receipt remain unverified. No financial state changed.')
   else setNotice(result.allocation==='REVIEW_REQUIRED'?'Test collection confirmed. Split allocation and settlement remain unverified.':'Independent sandbox collection confirmed. No real purchase was activated.')
  }catch(e){setError(e instanceof Error?e.message:'Test operation not confirmed.')}
  finally{await load();setBusy(false);setConfirmed(false)}
 }
 const total=mode==='DIRECT'?data?.amountMinor??100:data?.splitAmountMinor??10000
 const commission=mode==='DIRECT'?total:data?.splitCommissionMinor??1000
 return <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
 <h2 className="text-xl font-bold">Paystack payment setup and certification</h2>
 <p className="text-sm text-muted-foreground">Paystack is the preferred marketplace provider. Direct bank splits keep seller proceeds with the provider; MoMo disbursements require separate certification. Sellers do not enter gateway credentials. Certify direct and split sandbox collection. No real order, subscription, campaign, or payout is activated. Use provider test details only. Confirm your password in Profile → Security first.</p>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 {data&&<div className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-3"><div>Test checkout<strong className="block">{data.enabled?'Configured':'Not configured'}</strong></div><div>Signed test webhook<strong className="block">{data.webhook.enabled?(data.webhook.modern?'Modern signature':'Legacy test signature'):'Not configured'}</strong></div><div>Live marketplace<strong className="block">Disabled</strong></div></div>}
 {data&&<p className="break-all text-xs text-muted-foreground">Test webhook path: /api/v1/payments/paystack/sandbox-webhook. Successful collections require independent verification; allocation and settlement are separate checks.</p>}
 {data&&!data.enabled&&<p className="rounded-lg border p-3 text-sm">Sandbox transport disabled. Configure test credentials and the certification flag on the server.</p>}
 {data?.enabled&&<><div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Test route<select className="h-11 w-full rounded-md border bg-background px-3" value={mode} onChange={e=>{setMode(e.target.value as Mode);setRecipient('');setConfirmed(false)}}><option value="DIRECT">Platform direct</option><option value="STORE">Marketplace seller split</option><option value="ORGANIZATION">Event organizer split</option></select></label>
 {mode!=='DIRECT'&&<label className="space-y-1 text-sm">Verified test beneficiary<select className="h-11 w-full rounded-md border bg-background px-3" value={recipient} onChange={e=>{setRecipient(e.target.value);setConfirmed(false)}}><option value="">Choose beneficiary</option>{data.recipients.filter(r=>r.kind===mode).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}</div>
 {mode!=='DIRECT'&&!data.recipients.some(r=>r.kind===mode)&&<p className="text-sm text-muted-foreground">Complete sandbox settlement onboarding for a beneficiary first.</p>}
 <div className="grid grid-cols-1 gap-2 rounded-lg border p-3 text-sm sm:grid-cols-3"><div>Total <strong className="block">{money(total)}</strong></div><div>Platform gross <strong className="block">{money(commission)}</strong></div><div>Beneficiary gross <strong className="block">{money(total-commission)}</strong></div></div>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I authorize a test-only provider operation using my verified email.</label>
 <Button disabled={busy||!confirmed||(mode!=='DIRECT'&&!recipient)} onClick={()=>void run('INITIALIZE',crypto.randomUUID(),mode)}>Create {money(total)} test checkout</Button></>}
 {checkout&&<a href={checkout} target="_blank" rel="noopener noreferrer" className="block font-medium text-primary underline">Open Paystack test checkout</a>}
 <div className="space-y-2">{data?.items.map(item=>{const selected=item.beneficiaryKind??'DIRECT';const prefix='TEST-'+selected+'-';const evidence=item.sandboxAttempt?.collectionEvidence;return <div key={item.reference} className="space-y-2 rounded-lg border p-3 text-sm"><p className="break-all font-medium">{item.reference}</p><p>{money(item.totalMinor)} · {selected} · {item.sandboxAttempt?.collectionEvidence?(item.sandboxAttempt.collectionEvidence.allocation==='REVIEW_REQUIRED'?'Collection confirmed; allocation review required':'Collection confirmed (test only)'):item.sandboxAttempt?.checkout?.status??'Prepared'}</p>{!!item.sandboxAttempt?._count.notifications&&<p className="text-xs text-muted-foreground">Signed test notification received · independent verification still required.</p>}
 {evidence&&<div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-2 text-xs sm:grid-cols-4"><div>Purchase<strong className="block">{money(evidence.amountMinor)}</strong></div><div>Charged<strong className="block">{evidence.chargedMinor===null?'Not recorded':money(evidence.chargedMinor)}</strong></div><div>Provider fee<strong className="block">{evidence.feeMinor===null?'Not recorded':money(evidence.feeMinor)}</strong></div><div>Fee added to purchase<strong className="block">{evidence.customerFeeMinor===null?'Not recorded':money(evidence.customerFeeMinor)}</strong></div></div>}
 {data.enabled&&item.sandboxAttempt?.checkout&&item.reference.startsWith(prefix)&&<Button size="sm" variant="outline" disabled={busy||!confirmed} onClick={()=>void run('VERIFY',item.reference.slice(prefix.length),selected)}>Verify with provider</Button>}
 {data.enabled&&evidence?.chargedMinor!=null&&evidence.feeMinor!=null&&evidence.customerFeeMinor!=null&&item.reference.startsWith(prefix)&&<div className="space-y-2 border-t pt-2"><p className="text-xs text-muted-foreground">Inspect a Paystack test settlement batch using its numeric ID. Listing membership is not proof of the seller's allocation or funds received.</p><label className="block text-xs">Test settlement ID<input inputMode="numeric" maxLength={16} className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={settlementIds[item.reference]??''} onChange={e=>setSettlementIds(old=>({...old,[item.reference]:e.target.value.replace(/[^0-9]/g,'')}))}/></label><Button size="sm" variant="outline" disabled={busy||!confirmed||!/^[1-9][0-9]{0,15}$/.test(settlementIds[item.reference]??'')||!Number.isSafeInteger(Number(settlementIds[item.reference]))} onClick={()=>void run('OBSERVE_SETTLEMENT',item.reference.slice(prefix.length),selected,settlementIds[item.reference])}>Inspect test settlement</Button><label className="block text-xs">Existing test refund ID<input inputMode="numeric" maxLength={16} className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={refundIds[item.reference]??''} onChange={e=>setRefundIds(old=>({...old,[item.reference]:e.target.value.replace(/[^0-9]/g,'')}))}/></label><Button size="sm" variant="outline" disabled={busy||!confirmed||!/^[1-9][0-9]{0,15}$/.test(refundIds[item.reference]??'')||!Number.isSafeInteger(Number(refundIds[item.reference]))} onClick={()=>void run('OBSERVE_REFUND',item.reference.slice(prefix.length),selected,refundIds[item.reference])}>Inspect existing test refund</Button></div>}</div>})}
 {data?.items.length===0&&<p className="text-sm text-muted-foreground">No certification cases yet.</p>}</div>
 <MarketplaceFinanceObservation/>
 </section>
}
