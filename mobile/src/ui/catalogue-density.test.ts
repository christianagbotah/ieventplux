import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('compact service and marketplace previews share adaptive grid and retain detail actions',()=>{
 expect(read('ui/CatalogueGrid.tsx')).toContain('fontScale>1.25')
 for(const p of ['screens/ServicesScreen.tsx','components/ServiceAreaPanel.tsx','screens/MarketplaceStoreScreen.tsx'])expect(read(p)).toContain('<CatalogueGrid>')
 expect(read('screens/MarketplaceScreen.tsx')).toContain('numColumns={columns}')
 expect(read('components/ServiceProviderCard.tsx')).toContain('Availability unconfirmed')
 expect(read('screens/MarketplaceStoreScreen.tsx')).toContain('canAddBasketUnit(basket,v.id,v.available)')
})

test('quote action has centered natural-height text and a full accessible touch target',()=>{
 const source=read('components/ServiceProviderCard.tsx')
 expect(source).toContain("action:{alignSelf:'stretch',minHeight:44,justifyContent:'center',alignItems:'center'")
 expect(source).toContain("lineHeight:16,textAlign:'center'")
 expect(source).toContain('<Text style={s.actionText}>Get quote ›</Text>')
 expect(source).toContain('onPress={onQuote}')
 expect(source).toContain("accessibilityLabel={'Request quotation from '+name}")
})
