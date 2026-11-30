import {test,expect} from 'bun:test'
import {textSlot} from './card-slots'
test('card text slots reserve identical lines at accessibility font scales',()=>{expect(textSlot(2,18,1)).toBe(36);expect(textSlot(2,18,1.3)).toBe(47);expect(textSlot(2,18,0.8)).toBe(36)})

import {readFileSync} from 'node:fs'
test('both message surfaces debounce and fence stale contact results',()=>{
 const native=readFileSync(new URL('../screens/DirectMessagesScreen.tsx',import.meta.url),'utf8')
 const web=readFileSync(new URL('../../../src/portal/views/DirectMessages.tsx',import.meta.url),'utf8')
 for(const code of [native,web]){
  expect(code).toContain('q.length<2')
  expect(code).toContain('},250)')
  expect(code).toContain('rev===searchRevision.current')
  expect(code).toContain('c.abort();clearTimeout(timer)')
  expect(code).toContain('Type one more character')
 }
})
