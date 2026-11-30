import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {textSlot} from '../lib/card-slots'
test('vacancy directory slots stay aligned for short and long listings at accessible font scales',()=>{
 const native=readFileSync(new URL('../screens/JobsScreen.tsx',import.meta.url),'utf8')
 const web=readFileSync(new URL('../../../src/portal/views/Jobs.tsx',import.meta.url),'utf8')
 for(const scale of [1,1.25,1.5,2]) {
  expect(textSlot(2,20,scale)).toBe(Math.ceil(40*scale))
  expect(textSlot(2,19,scale)).toBe(Math.ceil(38*scale))
 }
 for(const slot of ['titleSlot','employerSlot','locationSlot','actionSlot'])expect(native).toContain(','+slot+']}') 
 expect(native).toContain('useWindowDimensions()')
 expect(web).toContain('h-[2.5em] leading-tight line-clamp-2')
 expect(web).toContain('h-5 truncate')
 expect(web).toContain('h-8 items-start')
 expect(web).toContain('line-clamp-2 break-words')
 expect(web).toContain('h-4 text-xs font-semibold')
 expect(native).toContain("navigation.push('Jobs',{id:j.id})")
 expect(web).toContain("navigate('/jobs/'+encodeURIComponent(j.id))")
})
