import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('owner event reference leads with real image cards instead of editorial hero',()=>{
 const native=read('../screens/DiscoverScreen.tsx'),card=read('../components/ReferenceEventCard.tsx'),web=read('../../../src/portal/views/Discover.tsx')
 expect(native.indexOf('leadEvents.map')).toBeLessThan(native.indexOf('style={styles.heroBlock}'))
 expect(native).toContain('bounds.y<offset+height')
 expect(card).toContain('event.coverImageUrl')
 expect(card).toContain('discoveryPriceLabel')
 expect(card).toContain('View event ›')
 expect(web.indexOf('referenceEvents.map')).toBeLessThan(web.indexOf('className="ievx-home-hero"'))
 expect(web).toContain('ReferenceEventTile')
})
test('reference catalogue has real photo categories, square images and genuine cart controls',()=>{
 const native=read('../screens/MarketplaceStoreScreen.tsx'),web=read('../../../src/portal/views/MarketplaceStorefront.tsx')
 for(const value of ['catalogueCategory','catalogueQuery','Search products','Add to cart']){expect(native).toContain(value);expect(web).toContain(value)}
 expect(native).toContain("aspectRatio:1")
 expect(web).toContain('aspect-square')
})
test('portrait media stage never claims real streaming or recording',()=>{
 const native=read('../screens/BroadcastScreen.tsx'),web=read('../../../src/portal/views/BroadcastView.tsx')
 expect(native).toContain('aspectRatio:3/4')
 expect(native).toContain('Close broadcast preview')
 expect(native).toContain('No live video or recording')
 expect(web).toContain('aspect-[3/4]')
 expect(web).toContain('Simulated preview · No live video or recording')
})
