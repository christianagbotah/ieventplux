import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const native=readFileSync(new URL('../screens/JobsScreen.tsx',import.meta.url),'utf8')
const web=readFileSync(new URL('../../../src/portal/views/Jobs.tsx',import.meta.url),'utf8')
test('jobs share premium discovery identity and truthful listing safeguards',()=>{
 for(const s of [native,web]){
  expect(s).toContain('iEventPlux Careers')
  expect(s).toContain('Jobs & opportunities')
  expect(s).toContain('Find your next opportunity')
  expect(s).toContain('Never pay to apply')
  expect(s).toContain('Post a vacancy')
 }
 expect(native).toContain('PremiumBackdrop mode="midnight"')
 expect(web).toContain('bg-gradient-to-br from-slate-950 to-teal-900')
})
test('pagination retries preserve loaded jobs and fence repeated requests',()=>{
 for(const s of [native,web]){
  expect(s).toContain('Retry loading more')
  expect(s).toContain('appendError?void more():setRevision')
  expect(s).toContain('pageLock.current===generation.current')
  const append=s.slice(s.indexOf('async function more()'),s.indexOf('return <',s.indexOf('async function more()')))
  expect(append).not.toContain('setItems([])')
  expect(append).toContain('new Map([...old,...r.items]')
  expect(append).toContain('if(pageLock.current===g)pageLock.current=null')
 }
})
