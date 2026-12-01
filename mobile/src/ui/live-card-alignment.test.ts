import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {textSlot} from '../lib/card-slots'
test('live preview and full directory reserve equal text space at accessibility sizes',()=>{
 const discover=readFileSync(new URL('../screens/DiscoverScreen.tsx',import.meta.url),'utf8')
 const live=readFileSync(new URL('../screens/LiveHubScreen.tsx',import.meta.url),'utf8')
 const web=readFileSync(new URL('../../../src/portal/views/LiveNow.tsx',import.meta.url),'utf8')
 for(const scale of [1,1.25,1.5,2]){
  expect(textSlot(2,17,scale)).toBe(Math.ceil(34*scale))
  expect(textSlot(2,22,scale)).toBe(Math.ceil(44*scale))
 }
 for(const token of ['textSlot(2,17,fontScale)','textSlot(1,17,fontScale)','textSlot(1,18,fontScale)'])expect(discover).toContain(token)
 expect(live).toContain('textSlot(2,22,fontScale)')
 expect(live).toContain('textSlot(1,18,fontScale)')
 expect(readFileSync(new URL("../lib/live-directory.ts",import.meta.url),"utf8")).toContain("b.status==='LIVE'")
 expect(web).toContain('h-12 line-clamp-2 break-words')
 expect(web).toContain('h-10 line-clamp-2 break-words')
 expect(web).toContain('mt-auto flex flex-wrap')
 expect(web).toContain('broadcastAccessLabel(b,money)')
 expect(readFileSync(new URL('../lib/live-directory.ts',import.meta.url),'utf8')).toContain('b.replayPriceMinor??b.priceMinor')
})
