import {expect,test} from 'bun:test'
import {parsePublicCatalogue,publicCatalogueHref,publicCataloguePrice} from './public-catalogue'
const item={storeSlug:'qa-store',storeName:'Test store',product:{id:'qa-product',name:'QA product',images:['/uploads/product.png'],variants:[{active:true,priceMinor:4500,currency:'GHS'},{active:true,priceMinor:6900,currency:'GHS'}]}}
test('valid public cards lead to the exact product, not an unreviewed cart mutation',()=>{
 const page=parsePublicCatalogue({items:[item],nextCursor:null})
 expect(publicCatalogueHref(page.items[0]!)).toBe('#/shop/qa-store?product=qa-product')
 expect(publicCataloguePrice(page.items[0]!)).toStartWith('From ')
})
test('malformed rows, duplicate IDs and unsafe route identities are rejected',()=>{
 for(const rows of [[{...item,storeSlug:'../admin'}],[item,item],[{...item,product:{...item.product,variants:[{active:true,priceMinor:-1,currency:'GHS'}]}}]])expect(()=>parsePublicCatalogue({items:rows,nextCursor:null})).toThrow()
 expect(()=>parsePublicCatalogue({items:Array(25).fill(item),nextCursor:null})).toThrow()
 expect(parsePublicCatalogue({items:[{...item,product:{...item.product,images:['//evil.invalid','javascript:alert(1)','/uploads/product.png']}}],nextCursor:null}).items[0]!.product.images).toEqual(['/uploads/product.png'])
})
test('missing or mixed comparable prices are not invented',()=>{
 for(const variants of [[],[{active:true,priceMinor:4500,currency:'GHS'},{active:true,priceMinor:1200,currency:'USD'}]])expect(publicCataloguePrice({...item,product:{...item.product,variants}})).toBe('View price')
})
