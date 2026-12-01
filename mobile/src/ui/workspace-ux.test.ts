import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('seller and product screens retain catalogue and stock rules',()=>{
 const seller=read('../screens/SellerStudioScreen.tsx'),product=read('../screens/SellerProductScreen.tsx')
 expect(seller).toContain('Manage stores, products, inventory and requests.')
 expect(seller).toContain('publication requires a verified email')
 expect(product).toContain('Opening stock starts at zero.')
 expect(product).toContain('parseSellerVariants(variants)')
 expect(product).toContain('fullWidth label=')
})
test('settlement options inherit theme and retain payment gates',()=>{
 const s=read('../screens/SellerPaymentSettingsScreen.tsx')
 expect(s).toContain('destinationTheme.selected.backgroundColor')
 expect(s).toContain('s.card.backgroundColor')
 expect(s).toContain('accessibilityRole="radio"')
 expect(s).toContain('Online checkout and live payouts remain disabled')
 expect(s).toContain('canRequestSettlement(view,draft,verified)')
})
test('organizer and seller cards align actions and preserve permissions',()=>{
 const org=read('../screens/OrganizerStudioScreen.tsx'),seller=read('../../../src/portal/views/MarketplaceSellerStudio.tsx')
 expect(org).toContain("eventActions:{flexDirection:'row',flexWrap:'wrap'")
 expect(org).toContain("{canEdit?<Pressable")
 expect(org).toContain("navigation.navigate('EventManagement'")
 expect(seller).toContain('grid grid-cols-3 gap-2')
 expect(seller).toContain('mt-auto w-full')
})
