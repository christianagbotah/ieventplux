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

test('feed, notification and enquiry screens prioritize meaningful content and preserve actions',()=>{
 const feed=read('../screens/FollowingScreen.tsx'),notices=read('../screens/NotificationsScreen.tsx'),enquiries=read('../screens/ServiceEnquiriesScreen.tsx')
 expect(feed).toContain('title="Latest updates"')
 expect(feed).toContain('poster:{height:158')
 expect(notices).toContain('{unread} unread')
 expect(notices).toContain('Mark all read')
 expect(enquiries).toContain('title="Private enquiries" action="Refresh"')
 expect(enquiries).toContain('No payment or booking.')
})

test('commerce detail actions are grouped while purchase and admission truth remain visible',()=>{
 const mobile=read('../screens/PurchaseRequestsScreen.tsx'),tickets=read('../screens/MyTicketsScreen.tsx')
 const web=read('../../../src/portal/views/PurchaseRequests.tsx'),cart=read('../../../src/portal/views/MarketplaceCart.tsx')
 expect(mobile).toContain('style={s.actions}')
 expect(mobile).toContain('No payment collected. This is a purchase request, not a confirmed order.')
 expect(mobile).toContain('onPress={()=>confirmAction(action)}')
 expect(tickets).toContain('style={styles.claimLink}')
 expect(tickets).toContain('admission is subject to verification at the door')
 expect(web).toContain('onClick={()=>void act(action)}')
 expect(cart).toContain('Estimated subtotal')
 expect(cart).toContain('No payment is collected until online checkout is enabled.')
})
