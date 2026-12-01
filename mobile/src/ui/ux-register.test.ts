import {expect,test} from 'bun:test'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../../',import.meta.url))
const register=readFileSync(resolve(root,'docs/UX_REVIEW_REGISTER.md'),'utf8')
const expected=['mobile/src/screens','src/portal/views'].flatMap(dir=>readdirSync(resolve(root,dir),{withFileTypes:true}).filter(e=>e.isFile()&&e.name.endsWith('.tsx')).map(e=>dir+'/'+e.name)).sort()
const gates=register.split('\n').filter(l=>/^- \[([ x])\] \x60[^\x60]+\.tsx\x60$/.test(l)).map(l=>({path:l.split(String.fromCharCode(96))[1],closed:l.startsWith('- [x]')}))
const ledger=register.split('\n').filter(l=>/^\| \x60[^\x60]+\.tsx\x60 \|/.test(l)).map(l=>({path:l.split(String.fromCharCode(96))[1],source:(l.split('|')[2]??'').trim(),evidence:(l.split('|')[3]??'').trim()}))
test('governing UX register tracks every native and web source route exactly once',()=>{
 expect(gates.map(g=>g.path).sort()).toEqual(expected)
 expect(ledger.map(g=>g.path).sort()).toEqual(expected)
})
test('route acceptance is backed by source, visual, interaction and accessibility evidence',()=>{
 for(const gate of gates){
  const row=ledger.find(r=>r.path===gate.path)
  expect(row).toBeDefined()
  expect(row?.source).toBeTruthy()
  expect(row?.source).not.toBe('Unaddressed')
  if(gate.closed){
   expect(row?.evidence).toMatch(/release:[0-9a-f]{40}/)
   for(const field of ['visual','interaction','accessibility'])expect(row?.evidence).toContain(field+':https://')
  }else expect(row?.evidence).toContain('Pending')
 }
})
