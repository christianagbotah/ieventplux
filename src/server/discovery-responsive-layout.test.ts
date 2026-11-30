import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
import {eventSectionLayout} from '../../mobile/src/lib/event-section-layout'
test('web uses shared category threshold and mobile landscape search cards',()=>{
 const view=readFileSync(new URL('../portal/views/Discover.tsx',import.meta.url),'utf8'),card=readFileSync(new URL('../portal/components/EventCard.tsx',import.meta.url),'utf8')
 expect(eventSectionLayout(2)).toBe('landscape')
 expect(eventSectionLayout(3)).toBe('rail')
 expect(view).toContain("layout==='landscape'")
 expect(view).toContain('responsiveLandscape compare={comparison(event)}')
 expect(card).toContain('ievx-event-landscape')
 expect(card).toContain('compare.onToggle()')
})
