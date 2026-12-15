import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const screen=readFileSync(new URL('../screens/MarketplaceScreen.tsx',import.meta.url),'utf8')

test('Shop lands on a searchable real product grid with a separate storefront tab',()=>{
 for(const feature of ["useState<ShopMode>('products')",'api.marketplace.catalogue(query,cursor)','Search marketplace products','Browse storefronts','ProductCard','resizeMode="contain"','aspectRatio:1','cataloguePrice(item.product.variants)'])expect(screen).toContain(feature)
 expect(screen).toContain("navigation.navigate('MarketplaceStore',{slug:item.storeSlug,productId:item.product.id,cart:false})")
 expect(screen).toContain("navigation.navigate('MarketplaceStore',{slug,cart:true,productId:undefined})")
 expect(screen).toContain('Online checkout and delivery are not yet enabled.')
})

test('product-first cards distinguish detail navigation from an explicit cart action',()=>{
 expect(screen).toContain('>View product ›</Text>')
 expect(screen).not.toContain('Choose &amp; add')
 expect(screen).toContain('Open product details. Adding to your cart is a separate action.')
 expect(screen).toContain('productAction:{marginTop:6,minHeight:44')
})
