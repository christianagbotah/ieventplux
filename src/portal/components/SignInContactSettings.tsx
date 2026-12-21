'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '../api'

export default function SignInContactSettings({owner,channel,onVerified}:{owner:string;channel:'EMAIL'|'SMS';onVerified:()=>Promise<void>}) {
  const [enabled,setEnabled]=useState(false)
  const [target,setTarget]=useState('')
  const [password,setPassword]=useState('')
  const [code,setCode]=useState('')
  const [sent,setSent]=useState(false)
  const [busy,setBusy]=useState(false)
  const [feedback,setFeedback]=useState('')
  const label=channel==='EMAIL'?'email address':'mobile number'
  useEffect(()=>{let active=true;api.get<{mobileSignup:boolean}>('/auth/signup-options').then(r=>{if(active)setEnabled(r.mobileSignup)}).catch(()=>{});return()=>{active=false}},[])
  if(!enabled)return null
  async function submit(confirm:boolean) {
    if(busy)return
    setBusy(true);setFeedback('')
    try {
      const result=await api.post<{devVerificationCode?:string}>(confirm?'/auth/link-contact-confirm':'/auth/link-contact-code',{expectedUserId:owner,channel,target,password,...(confirm?{code}:{})})
      if(confirm){setTarget('');setPassword('');setCode('');setSent(false);setFeedback('Sign-in contact verified.');await onVerified()}
      else {setSent(true);setFeedback(result.devVerificationCode?'Development test code: '+result.devVerificationCode:'Check for a verification code. If it does not arrive, check the address or number and try again.')}
    } catch(e){setFeedback(e instanceof Error?e.message:'Could not verify your sign-in contact.')}
    finally {setBusy(false)}
  }
  return <section className="space-y-2 rounded-xl border p-3" aria-label={'Add '+label}>
    <h3 className="font-semibold">Add {label}</h3>
    <p className="text-sm text-muted-foreground">Verify a second way to sign in and recover your account.</p>
    <label className="block text-sm">{channel==='EMAIL'?'Email address':'Mobile number'}<Input type={channel==='EMAIL'?'email':'tel'} autoComplete={channel==='EMAIL'?'email':'tel'} value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);setSent(false);setCode('');setFeedback('')}}/></label>
    <label className="block text-sm">Current password<Input type="password" autoComplete="current-password" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
    {sent&&<label className="block text-sm">Verification code<Input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value)}/></label>}
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy||!target.trim()||!password} onClick={()=>void submit(false)}>{sent?'Request another code':'Send code'}</Button>
    {sent&&<Button type="button" disabled={busy||!password||!/^\d{6}$/.test(code.trim())} onClick={()=>void submit(true)}>Verify and add</Button>}</div>
    {feedback&&<p role="status" className="text-sm">{feedback}</p>}
  </section>
}
