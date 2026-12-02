'use client'
import {useState} from 'react'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {COUNTRIES} from '../lib/venue-countries'
export function SearchableServiceCountry({value,onChange,disabled=false}:{value:string;onChange:(v:string)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState('')
 const selected=COUNTRIES.find(c=>c.code===value)
 const q=query.trim().toLowerCase()
 const matches=COUNTRIES.filter(c=>c.name.toLowerCase().includes(q)||c.code.toLowerCase().includes(q))
 return <div className="min-w-0 space-y-1"><Label htmlFor="service-country-button">Country</Label><button id="service-country-button" type="button" disabled={disabled} aria-expanded={open} aria-controls="service-country-options" className="flex min-h-11 w-full items-center justify-between rounded-md border bg-background px-3 text-left text-sm" onClick={()=>{setQuery('');setOpen(v=>!v)}}>{selected?.name??'Choose country'}<span aria-hidden>⌄</span></button>{open&&<div id="service-country-options" className="space-y-1 rounded-md border bg-card p-2"><Input aria-label="Search countries" placeholder="Search countries…" value={query} onChange={e=>setQuery(e.target.value)}/><div className="max-h-52 overflow-y-auto" role="group" aria-label="Countries">{matches.length===0?<p className="p-2 text-sm text-muted-foreground">No matching countries</p>:matches.map(c=><button type="button" key={c.code} aria-pressed={c.code===value} className="flex min-h-10 w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-sm hover:bg-muted" onClick={()=>{onChange(c.code);setOpen(false);setQuery('')}}>{c.name}{c.code===value&&<span aria-hidden>✓</span>}</button>)}</div></div>}</div>
}
