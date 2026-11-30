'use client'
import {useEffect,useState} from 'react'
import {Wallet,ShieldCheck} from 'lucide-react'
import {SubmissionFeedback} from '@/components/ui/submission-feedback'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {isEmailVerificationRequired,shopVerificationHref} from '../lib/shop-verification'
import {useToast} from '@/hooks/use-toast'
import {DEFAULT_PREFERENCES,type PaymentPreferences} from '@/lib/marketplace-payment-preferences'
type Settings={preferences:PaymentPreferences;commissionBps:number|null;commissionScope:string|null;settlementStatus:'NOT_CONFIGURED'|'REQUESTED'|'MOMO_REVIEW_REQUIRED'|'SANDBOX_VERIFIED'|'REJECTED';settlementAccount:{maskedAccount:string|null;bankName:string|null}|null;checkoutEnabled:false}
export function MarketplacePaymentSettings({slug}:{slug:string}){
 const [settings,setSettings]=useState<Settings|null>(null)
 const [draft,setDraft]=useState<PaymentPreferences>(DEFAULT_PREFERENCES)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [verificationRequired,setVerificationRequired]=useState(false)
 const [success,setSuccess]=useState('')
 const [attempt,setAttempt]=useState(0)
 const {toast}=useToast()
 const path='/marketplace/stores/'+encodeURIComponent(slug)+'/payment-settings'
 useEffect(()=>{let active=true;setSettings(null);setError('');api.get<Settings>(path).then(data=>{if(active){setSettings(data);setDraft(data.preferences)}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Unable to load payment settings.')});return()=>{active=false}},[path])
 function fail(e:unknown,fallback:string){const message=e instanceof Error?e.message:fallback;setError(message);setVerificationRequired(isEmailVerificationRequired(e));setAttempt(n=>n+1);toast({title:'Action could not be completed',description:message,variant:'destructive',duration:10000})}
 async function save(){if(busy)return;setBusy(true);setError('');setSuccess('');try{const result=await api.patch<Settings>(path,draft);setSettings(result);setDraft(result.preferences);setSuccess('Payment preferences saved.');toast({title:'Payment preferences saved'})}catch(e){fail(e,'Unable to save.')}finally{setBusy(false)}}
 async function requestReview(){if(busy)return;setBusy(true);setError('');setSuccess('');try{await api.post(path.replace(/payment-settings$/,'settlement-onboarding'),{});setSettings(await api.get<Settings>(path));setSuccess('Settlement preference submitted for review.');toast({title:'Settlement review requested'})}catch(e){fail(e,'Request failed.')}finally{setBusy(false)}}
 return <section className="space-y-3 rounded-xl border bg-card p-2.5 sm:p-4" aria-label="Payment and settlement settings">
 <div className="flex items-start gap-3"><Wallet className="size-6 shrink-0 text-primary"/><div><h2 className="text-lg font-bold">Payment & settlement settings</h2><p className="text-sm text-muted-foreground">Choose how you would like to accept payments once checkout is available.</p></div></div>
 <div className="rounded-xl border border-amber-500/30 p-3 text-sm"><ShieldCheck className="mr-2 inline size-4"/>Online checkout is not active yet. Choose your preferred settlement method and submit it for review. No separate Paystack account is needed for this request.</div>
 <SubmissionFeedback message={error} attempt={attempt} bringIntoView={attempt>0} action={verificationRequired&&<a className="inline-flex min-h-10 items-center font-semibold underline underline-offset-4" href={shopVerificationHref(slug)}>Click here to verify your email</a>}/>
 {!settings?<p className="text-sm text-muted-foreground">{error?'Payment preferences unavailable.':'Loading preferences…'}</p>:<>
 <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-payment-preference-groups>
 <fieldset disabled={busy} className="min-w-0" data-payment-methods><legend className="mb-2 text-sm font-semibold">Preferred payment methods</legend>
 <div className="ievx-payment-options">
 {([['mobileMoney','Mobile money'],['card','Debit / credit card'],['cash','Cash on delivery / pickup']] as const).map(([key,label])=><label key={key} className="ievx-payment-option"><input type="checkbox" className="size-4 shrink-0 accent-primary" checked={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.checked})}/><span>{label}</span></label>)}
 </div>
 </fieldset>
 <fieldset disabled={busy} className="min-w-0 lg:border-l lg:border-border lg:pl-3" data-settlement-destination><legend className="mb-2 text-sm font-semibold">Preferred settlement destination</legend>
 <div className="ievx-settlement-options">{(['BANK','MOMO'] as const).map(value=><label key={value} className="ievx-payment-option"><input type="radio" className="size-4 shrink-0 accent-primary" name={'destination-'+slug} value={value} checked={draft.destination===value} onChange={()=>setDraft({...draft,destination:value})}/><span>{value==='BANK'?'Bank account':'Mobile money wallet'}</span></label>)}</div>
 <p className="mt-2 text-xs text-muted-foreground">Mobile Money wallet settlement is awaiting provider approval; bank split settlement is the current test route.</p>
 </fieldset>
 </div>
 <div className="rounded-xl bg-muted/40 p-3 text-sm"><p>Configured platform commission: <strong>{settings.commissionBps===null?'Not configured':(settings.commissionBps/100).toFixed(2)+'%'}</strong></p><p className="mt-1 text-xs text-muted-foreground">Cash payments cannot be split automatically. Processing fees and tax arrangements remain subject to approval. Do not send account numbers or PINs here.</p></div>
 <SubmissionFeedback message={success} success/><div className="flex justify-end"><Button loading={busy} onClick={()=>void save()}>{busy?'Saving…':'Save payment preferences'}</Button></div><div className="space-y-2 rounded-xl border p-3 text-sm"><strong>Settlement onboarding: {settings.settlementStatus==='MOMO_REVIEW_REQUIRED'?'Mobile Money review pending':settings.settlementStatus.replaceAll('_',' ').toLowerCase()}</strong>{settings.settlementAccount?.maskedAccount&&<p>{settings.settlementAccount.bankName} · {settings.settlementAccount.maskedAccount} (test only)</p>}<p className="text-muted-foreground">Finance staff handle gateway setup. Mobile Money requests record your preference only; account ownership and provider settlement must be confirmed before activation. Never enter a PIN or OTP here.</p>{settings.settlementStatus==='NOT_CONFIGURED'&&<Button variant="outline" disabled={busy||JSON.stringify(settings.preferences)!==JSON.stringify(draft)||(!settings.preferences.mobileMoney&&!settings.preferences.card)} onClick={()=>void requestReview()}>Request settlement onboarding</Button>}</div></>}
 </section>
}
