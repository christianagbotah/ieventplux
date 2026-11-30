import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('header switches resolved appearance directly with a compact accessible icon',()=>{
 const t=read('components/ThemeToggle.tsx')
 for(const v of ["setPreference(dark?'light':'dark')",'Switch to light theme','Switch to dark theme','width:44,height:44','disabled={!ready}'])expect(t).toContain(v)
 expect(read('../App.tsx')).toContain('headerRight:()=> <ThemeToggle')
 expect(read('screens/DiscoverScreen.tsx')).toContain('<ThemeToggle inverted={dark}/>')
 expect(read('screens/LoginScreen.tsx')).toContain('<ThemeToggle inverted/>')
 expect(read('screens/DiscoverScreen.tsx')).toContain('compact={compactHeader}')
})
