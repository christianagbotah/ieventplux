import {readFileSync} from 'node:fs'
import {expect,test} from 'bun:test'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('purchase history is discoverable in shop and account across platforms',()=>{
 for(const p of ['../screens/MarketplaceScreen.tsx','../screens/AccountScreen.tsx','../../../src/portal/views/MarketplaceExplore.tsx','../../../src/portal/views/Me.tsx'])expect(read(p)).toContain('My purchase requests')
 expect(read('../screens/PurchaseRequestsScreen.tsx')).toContain("returnTo:'PurchaseRequests'")
 expect(read('../screens/LoginScreen.tsx')).toContain("navigation.replace('PurchaseRequests',{id:route.params?.purchaseRequestId})")
 for(const p of ['../components/MarketplaceActivity.tsx','../../../src/portal/components/MarketplaceActivity.tsx'])expect(read(p)).toContain('My requests')
})
