import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('primary tabs have bounded widths and accessible narrow or scaled layout',()=>{
 const s=read('../components/AppTabBar.tsx')
 for(const x of ['MAIN_TABS.map','minWidth:0,minHeight:48','fontScale>=1.3||width<340','numberOfLines={expanded?2:1}','accessibilityLabel={tab.label}'])expect(s).toContain(x)
})
test('web assistant respects the same desktop breakpoint as bottom navigation',()=>{
 const s=read('../../../src/portal/components/VoiceAssistant.tsx')
 expect(s).toContain('lg:bottom-6')
 expect(s).toContain('bottom-[calc(4.75rem+env(safe-area-inset-bottom))]')
 expect(s).not.toContain('md:bottom-6')
})
test('marketplace prioritizes search while preserving checkout limitations and navigation',()=>{
 const s=read('../../../src/portal/views/MarketplaceExplore.tsx')
 expect(s.indexOf('aria-label="Search stores"')).toBeLessThan(s.indexOf('aria-label="My purchase requests"'))
 expect(s).toContain("navigate('/cart')")
 expect(s).toContain('Online checkout, shipping and refunds are not yet enabled.')
})
