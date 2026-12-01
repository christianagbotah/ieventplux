'use client'

import { useEffect, useRef, useState } from 'react'
import { Sparkles, ArrowRight } from 'lucide-react'
import { api } from '../api'
import {usePortal} from '../store'
import {Button} from '@/components/ui/button'
import { navigate } from '../router'
import { EventCard, EventCardSkeleton, type EventCardData } from './EventCard'

// General catalogue picks by default; explicit per-view personalization.
interface RecommendResponse {
  items: EventCardData[]
  reasons: Record<string, string>
  degraded: boolean
  note?: string | null
  personalized?:boolean
}

export function ForYouRail(){
 const owner=usePortal(s=>s.user?.id)
 return owner?<Rail key={owner} owner={owner}/>:null
}
function Rail({owner}:{owner:string}){
 const [data,setData]=useState<RecommendResponse|null>(null),[failed,setFailed]=useState(false),[personalize,setPersonalize]=useState(false),[loading,setLoading]=useState(true),[rev,setRev]=useState(0)
 const revision=useRef(0)
 useEffect(()=>{
  const request=++revision.current;let cancelled=false
  setLoading(true);setFailed(false);setData(null)
  void api.post<RecommendResponse>('/ai/recommend',{expectedUserId:owner,personalize}).then(res=>{
   if(!cancelled&&request===revision.current&&usePortal.getState().user?.id===owner)setData(res)
  }).catch(()=>{if(!cancelled&&request===revision.current)setFailed(true)}).finally(()=>{if(!cancelled&&request===revision.current)setLoading(false)})
  return()=>{cancelled=true}
 },[owner,personalize,rev])
 return <section className="mb-8 space-y-3" aria-label="Event recommendations">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="text-lg font-bold">{data?.personalized?'Picked for you':'Upcoming event picks'}</h2><p className="text-xs text-muted-foreground">{data?.personalized?'Matched using your selected history.':'General suggestions from public events.'}</p></div>
   <Button size="sm" variant="outline" onClick={()=>{revision.current++;setData(null);setPersonalize(v=>!v)}}>{personalize?'Use general suggestions':'Use my history'}</Button>
  </div>
  <p className="text-xs text-muted-foreground">Personalization is optional and uses your public-event tickets, saves and followed organizers on our server. No history is sent to an AI provider.</p>
  {failed&&<div role="alert" className="text-sm">Recommendations unavailable. <Button size="sm" variant="outline" onClick={()=>setRev(n=>n+1)}>Retry</Button></div>}
  {loading&&<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({length:4}).map((_,i)=><EventCardSkeleton key={i}/>)}</div>}
  {data?.note&&<p className="text-xs text-muted-foreground">{data.note}</p>}
  {data&&!data.items.length&&<p className="text-sm text-muted-foreground">No upcoming recommendations in the current catalogue.</p>}
  {data&&data.items.length>0&&<>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.items.map((event, i) => (
          <EventCard
            key={event.id}
            event={event}
            index={i}
            footer={
              data.personalized && data.reasons[event.id] ? (
                <p className="flex items-start gap-1.5 border-t border-border/50 pt-2.5 text-xs leading-relaxed text-muted-foreground">
                  <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-primary" aria-hidden />
                  {data.reasons[event.id]}
                </p>
              ) : undefined
            }
          />
        ))}
      </div>
      <div className="mt-4">
        <button
          type="button"
          className="efx-underline-slide-link"
          style={{ fontSize: '0.875rem', fontWeight: 600, color: 'inherit', display: 'inline-flex', alignItems: 'center' }}
          onClick={() => navigate('/#ai-search')}
        >
          Search for something specific <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </>}
    </section>
}
