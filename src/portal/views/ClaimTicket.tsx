'use client'

import {useEffect,useRef,useState} from 'react'
import {Ticket,CheckCircle2,Loader2} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {api} from '../api'
import {navigate} from '../router'
import {usePortal} from '../store'
import {validTicketTransferToken} from '../../../mobile/src/lib/ticket-transfer-link'

export default function ClaimTicket({token}:{token:string}){
 const user=usePortal(state=>state.user),booted=usePortal(state=>state.booted)
 return <Claim key={(user?.id??'guest')+':'+token} token={token} booted={booted}/>
}
function Claim({token,booted}:{token:string;booted:boolean}){
 const user=usePortal(state=>state.user)
 const [state,setState]=useState<'idle'|'claiming'|'done'|'error'>('idle'),[message,setMessage]=useState('')
 const active=useRef(false),lock=useRef(false)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 const valid=validTicketTransferToken(token)
 const claim=async()=>{
  if(!user||!valid||lock.current||state==='done')return
  const account=user.id,current=()=>active.current&&usePortal.getState().user?.id===account
  lock.current=true;setState('claiming');setMessage('')
  try{
   const result=await api.post<{claimed:boolean;ticketId:string}>('/tickets/transfer/'+token,{expectedUserId:account})
   if(!current())return
   if(result.claimed!==true||!result.ticketId)throw Error('The server did not confirm a ticket claim.')
   setState('done')
  }catch(err){if(current()){setState('error');setMessage(err instanceof Error?err.message:'Could not confirm your claim. Check My Tickets before retrying.')}}
  finally{lock.current=false}
 }
 const auth=(view:string)=>navigate('/'+view+'?continue='+encodeURIComponent('/claim/'+token))
 return <section className="mx-auto max-w-md px-3 py-4 sm:py-6">
  <div className="space-y-4 rounded-2xl border bg-card p-5 text-center shadow-sm sm:p-7">
   {state==='done'?<CheckCircle2 className="mx-auto size-12 text-emerald-600"/>:state==='claiming'?<Loader2 className="mx-auto size-12 animate-spin text-primary"/>:<Ticket className="mx-auto size-12 text-primary"/>}
   <h1 className="text-xl font-bold">{!valid?'Invalid transfer link':state==='done'?'Ticket claimed':state==='claiming'?'Claiming your ticket…':'Receive a ticket'}</h1>
   {!valid?<><p>This invitation is not a valid iEventPlux ticket link.</p><Button onClick={()=>navigate('/')}>Discover events</Button></>:!booted?<p role="status">Checking your account…</p>:!user?<><p className="text-sm text-muted-foreground">Sign in or create an account. You will return here to confirm the transfer yourself.</p><div className="flex flex-wrap justify-center gap-2"><Button onClick={()=>auth('signin')}>Sign in</Button><Button variant="outline" onClick={()=>auth('register')}>Create account</Button></div></>:state==='done'?<><p className="text-sm text-muted-foreground">The ticket is now in your account. Open My Tickets to find the new entry pass.</p><Button onClick={()=>navigate('/me?tab=tickets',{replace:true})}>View my tickets</Button></>:<>
    <p className="text-sm text-muted-foreground">Confirm this transfer to <strong className="break-all text-foreground">{user.displayName} ({user.email})</strong>. Only claim tickets intended for you.</p>
    {message?<p role="alert" className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{message}</p>:null}
    <Button className="w-full min-h-11" disabled={state==='claiming'} onClick={()=>void claim()}>{state==='claiming'?'Claiming…':'Claim this ticket'}</Button>
    <Button variant="ghost" className="w-full" disabled={state==='claiming'} onClick={()=>navigate('/me?tab=tickets')}>View my tickets instead</Button>
   </>}
  </div>
 </section>
}
