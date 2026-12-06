'use client'
import {useId,useState} from 'react'
import {Globe2,ChevronDown,Check,Search} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover'
import {countryLabel} from '../lib/global-locations'

type Country={code:string;count:number}
export function DiscoveryCountryPicker({countries,value,onChange,label,compact=false}:{countries:Country[];value:string;onChange:(value:string)=>void;label:string;compact?:boolean}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState('')
 const id=useId(),q=query.trim().toLowerCase()
 const matches=countries.filter(c=>!q||c.code.toLowerCase().includes(q)||countryLabel(c.code).toLowerCase().includes(q))
 const choose=(code:string)=>{onChange(code);setOpen(false);setQuery('')}
 const options=<>
   <div className="relative"><label htmlFor={id} className="sr-only">Search countries</label><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden/><Input id={id} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search countries" autoComplete="off" className="min-h-11 pl-9"/></div>
   <div role="group" aria-label="Available event countries" className="mt-2 max-h-60 overflow-y-auto">
    <button type="button" aria-pressed={!value} onClick={()=>choose('')} className="flex min-h-11 w-full items-center justify-between rounded-md px-2 text-left text-sm hover:bg-muted focus-visible:outline-primary">Worldwide{!value&&<Check className="size-4" aria-hidden/>}</button>
    {matches.map(c=><button key={c.code} type="button" aria-pressed={value===c.code} onClick={()=>choose(c.code)} className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted focus-visible:outline-primary"><span className="flex-1">{countryLabel(c.code)} ({c.count})</span>{value===c.code&&<Check className="size-4 shrink-0" aria-hidden/>}</button>)}
    {!matches.length&&<p role="status" className="p-2 text-sm text-muted-foreground">{q?'No matching event countries.':'No country suggestions available.'}</p>}
   </div>
 </>
 const triggerLabel=<><Globe2 className="size-4 shrink-0" aria-hidden/><span className="min-w-0 flex-1 truncate text-left">{value?countryLabel(value):'Worldwide'}</span><ChevronDown className="size-4 shrink-0" aria-hidden/></>
 // The mobile filter sheet is already a dialog: keep its country controls
 // within that focus boundary instead of opening a second portal.
 if(!compact)return <div className="min-w-0 space-y-2">
  <Button variant="outline" aria-label={label} aria-expanded={open} aria-controls={open?id+'-options':undefined} className="min-h-11 w-full justify-between gap-2" onClick={()=>{setOpen(v=>!v);setQuery('')}}>{triggerLabel}</Button>
  {open&&<div id={id+'-options'} className="rounded-lg border bg-popover p-2 text-popover-foreground">{options}</div>}
 </div>
 return <Popover open={open} onOpenChange={next=>{setOpen(next);setQuery('')}}>
  <PopoverTrigger asChild><Button variant="outline" aria-label={label} className="h-12 w-[170px] justify-between gap-2 rounded-xl">{triggerLabel}</Button></PopoverTrigger>
  <PopoverContent align="start" aria-label="Select event country" className="w-[min(19rem,calc(100vw-2rem))] p-2">{options}</PopoverContent>
 </Popover>
}
