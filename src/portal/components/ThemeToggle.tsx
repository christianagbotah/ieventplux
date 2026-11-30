'use client'
import {useEffect,useState} from 'react'
import {useTheme} from 'next-themes'
import {Moon,Sun} from 'lucide-react'
import {Button} from '@/components/ui/button'

export function ThemeToggle(){
 const {resolvedTheme,setTheme}=useTheme()
 const [mounted,setMounted]=useState(false)
 useEffect(()=>setMounted(true),[])
 const dark=mounted&&resolvedTheme==='dark'
 const Icon=dark?Sun:Moon
 const label=dark?'Switch to light theme':'Switch to dark theme'
 return <Button type="button" variant="ghost" size="icon" className="rounded-full shrink-0 min-h-10 min-w-10" disabled={!mounted} aria-label={label} title={label} onClick={()=>setTheme(dark?'light':'dark')}><Icon className="size-5" aria-hidden/></Button>
}
