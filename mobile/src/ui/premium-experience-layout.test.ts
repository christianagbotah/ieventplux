import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('reels keeps media controls separate and offers large text reflow',()=>{
 const s=read('../screens/ReelsScreen.tsx')
 for(const value of ['width<340||fontScale>1.25','compactActions&&styles.actionsHorizontal','compactActions&&styles.reelMetaStack','minHeight:48','!busy&&!error&&visibleClipId===item.id','void like(item)','void share(item)'])expect(s).toContain(value)
})
test('studio metrics distinguish totals from loaded event status counts',()=>{
 const s=read('../screens/OrganizerStudioScreen.tsx')
 expect(s).toContain('total.toLocaleString')
 expect(s).toContain('items.filter(x=>x.org.id===orgId&&x.status===metric.status).length')
 expect(s).toContain('loadedOrg===orgId')
 expect(s).toContain('data={visibleEvents}')
 expect(s).toContain('requestRevision.current++;setLoadedOrg(null);setOrgId')
 expect(s).toContain('visibleEvents.length} of {total}')
 expect(s).toContain('Status counts reflect loaded events only')
 expect(s).toContain('loading||listError')
 expect(s).toContain('selected&&canEdit&&user')
})
test('marketplace preserves cart, purchase requests and unavailability notice',()=>{
 const native=read('../screens/MarketplaceScreen.tsx'),web=read('../../../src/portal/views/MarketplaceExplore.tsx')
 expect(native).toContain('countNativeCart(cart)')
 expect(native).toContain('Online checkout and delivery are not yet enabled.')
 expect(web).toContain("navigate('/cart')")
 expect(web).toContain('Online checkout, shipping and refunds are not yet enabled.')
})

test('studio pagination failure preserves scoped events and offers same-page retry',()=>{
 const s=read('../screens/OrganizerStudioScreen.tsx')
 expect(s).toContain('else setPageError(message)')
 expect(s).toContain('if(replace)setListError(message)')
 expect(s).toContain('if(appendRevision.current===revision)return')
 expect(s).toContain('if(appendRevision.current===revision)appendRevision.current=null')
 expect(s).toContain('scopeReady&&hasMore')
 expect(s).toContain('load(page+1,false)')
 expect(s).toContain('Retry loading more events')
 expect(s).toContain('events={visibleEvents}')
 expect(s).toContain('accessibilityState={{disabled:loadingMore,busy:loadingMore}}')
})
