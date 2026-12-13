import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('home has sticky controls outside virtualized list and bounded public teaser rails',()=>{
 const s=read('screens/DiscoverScreen.tsx'),activity=read('components/DiscoverActivity.tsx')
 expect(s.indexOf('<View style={styles.stickyControls}')).toBeLessThan(s.indexOf('<FlatList<DiscoveryEventCard>\n'))
 for(const v of ['Coming up','DiscoverActivity','VerifiedReelMedia','heroVisible','api.discovery.filterEvents','state.home.upcoming.slice(0,8)'])expect(s).toContain(v)
 for(const v of ['api.discovery.products()','api.marketplace.stores()','api.marketplace.store(s.slug)', "p.status==='ACTIVE'",'api.serviceProviders.discover','api.discovery.reels()','slice(0,3)'])expect(activity).toContain(v)
})
test('relative or failed image paths never leave a blank poster',()=>{
 const s=read('components/DiscoveryArtwork.tsx')
 for(const v of ['absoluteUrl(uri)','onError={()=>setFailed(source)}','source&&failed!==source','<TileGlyph'])expect(s).toContain(v)
})
test('meeting choices are selects and switches, not competing action buttons',()=>{
 const s=read('screens/PersonalMeetingsScreen.tsx')
 for(const v of ['<SelectField label="Meeting type"','<SelectField label="Who can join?"','<Switch accessibilityLabel="Waiting room"','<Switch accessibilityLabel="Schedule for later"','scheduled?Number(repeat):1','scheduled?Number(duration):60'])expect(s).toContain(v)
 expect(s).not.toContain('Enable waiting room')
})

test('category and upcoming previews reuse approved landscape row for one or two events',()=>{
 const s=read('screens/DiscoverScreen.tsx')
 for(const v of ['eventSectionLayout(events.length)',"layout==='landscape'",'<EventRow key={event.id}', '<EventPreviewSection events={state.home.upcoming.filter'])expect(s).toContain(v)
})

test('owner reference uses real artwork-led event cards before secondary discovery content',()=>{const s=read('screens/DiscoverScreen.tsx');expect(s.indexOf('slides.slice(0,3)')).toBeLessThan(s.indexOf('<DiscoverActivity navigation='));for(const token of ['styles.referenceEvent','LinearGradient','styles.referenceEventTitle','styles.referenceJoin','discoveryPriceLabel(event.ticketTypes??[],formatMinor)','event.org.name'])expect(s).toContain(token)})

test('reference feed reserves equal two-line title slots at accessibility font scales',()=>{const s=read('screens/DiscoverScreen.tsx');expect(s).toContain('height:Math.ceil(48*Math.max(1,fontScale))');expect(s).toContain('styles.referenceEventTitle')})
