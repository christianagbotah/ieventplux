import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'

test('web Discover matches native mobile event preview layout rules',()=>{
 const view=readFileSync(new URL('../portal/views/Discover.tsx',import.meta.url),'utf8')
 const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8')
 const card=readFileSync(new URL('../portal/components/EventCard.tsx',import.meta.url),'utf8')
 expect(view).toContain('const landscape=events.length<=2')
 expect(view).toContain('ievx-discovery-preview--landscape')
 expect(view).toContain('ievx-discovery-preview--rail')
 expect(view).toContain('<EventPreviewSection events={home.liveNow}')
 expect(view.match(/<EventPreviewSection events=/g)?.length).toBeGreaterThanOrEqual(4)
 expect(css).toContain('.ievx-public .ievx-discovery-preview--rail')
 expect(css).toContain('flex-wrap:nowrap;overflow-x:auto')
 expect(css).toContain('scroll-snap-type:x mandatory')
 expect(css).toContain('.ievx-public .ievx-discovery-preview--landscape')
 expect(css).toContain('flex-direction:column;gap:8px')
 expect(card).toContain('responsiveLandscape?" ievx-event-landscape":""')
 expect(card).toContain('compare.onToggle()')
})
