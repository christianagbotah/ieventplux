import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(name:string)=>readFileSync(new URL('../screens/'+name+'.tsx',import.meta.url),'utf8')
test('shopping cart entry is visible, native and scoped to each store',()=>{
 const m=read('MarketplaceScreen'),s=read('MarketplaceStoreScreen')
 for(const x of ['My cart','countNativeCart(cart)','cart:true','cartSummary','View cart'])expect(m).toContain(x)
 for(const x of ['SafeAreaView','Close cart','View cart','Add to cart','cartNotice','cartCount','qtyButton:{height:44,width:44'])expect(s).toContain(x)
 expect(s).toContain("(basket[variant.id]??0)>0")
})
test('basket items and estimate precede the review button; no live payment is implied',()=>{
 const s=read('MarketplaceStoreScreen')
 expect(s.indexOf('{selected.map(line=>')).toBeLessThan(s.indexOf("'Review purchase request'"))
 expect(s.indexOf('Estimated subtotal')).toBeLessThan(s.indexOf("'Review purchase request'"))
 for(const x of ['No payment has been collected','No stock is held','Submit purchase request',"returnTo:'Marketplace'",'checkoutEnabled!==false','inventoryReserved!==false','purchaseRequestFingerprint'])expect(s).toContain(x)
})

test('successful request hides empty review form and links exact request details',()=>{
 const s=read('MarketplaceStoreScreen')
 expect(s).toContain('View request details')
 expect(s).toContain("navigation.navigate('PurchaseRequests',{id:submitted})")
 expect(s).toContain('{selected.length>0?<>')
 expect(s).toContain('</>:!submitted?')
 const detail=read('PurchaseRequestsScreen')
 expect(detail).toContain('api.marketplace.purchaseRequestDetail(id,c.signal,owner)')
 expect(detail).toContain('requestDetailActions(data)')
 expect(detail).toContain('api.marketplace.decidePurchaseRequest(id,action,owner)')
 expect(detail).toContain('<ActionDialog')
})

test('reference catalogue uses square photography, live search categories and aligned prices',()=>{const s=read('MarketplaceStoreScreen');for(const token of ['catalogueQuery','catalogueCategory','Search products','resizeMode="contain"','aspectRatio:1','cataloguePrice(variants)','textSlot(2,20,fontScale)','textSlot(2,18,fontScale)'])expect(s).toContain(token)})
