import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
test('web Discover applies native-style compact grids to search, live, featured and category previews',()=>{
 const view=readFileSync(new URL('../portal/views/Discover.tsx',import.meta.url),'utf8'),css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8'),card=readFileSync(new URL('../portal/components/EventCard.tsx',import.meta.url),'utf8')
 expect(view.match(/className="ievx-discovery-grid"/g)?.length).toBeGreaterThanOrEqual(5)
 expect(view).not.toContain('responsiveLandscape compare={comparison(event)}')
 expect(css).toContain('@media(min-width:320px){.ievx-discovery-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}')
 expect(css).toContain('.ievx-discovery-grid h3')
 expect(css).toContain('.ievx-discovery-grid .ievx-event-footer {margin-top:auto')
 expect(card).toContain('compare.onToggle()')
})
