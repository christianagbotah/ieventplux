import {parseProductDetails} from './marketplace-policy'
import { expect, test } from 'bun:test'
import { availableStock, parseProductDraft, parseVariantPriceChange, parseStockAdjustment, parseStoreDraft, stockChangeAllowed } from './marketplace-policy'

const goodStore = { name:'Kente & Culture Ghana', slug:'kente-culture-gh', category:'Fashion and crafts' }
const goodProduct = {
 name:'Handwoven Kente ceremonial cloth', slug:'woven-kente-ceremonial',
 description:'Authentic Ghanaian handwoven cloth with full measurements, care notes, and provenance.',
 category:'Traditional apparel', productKind:'GOODS',
 specifications:{ Material:'Cotton weave', 'Length cm':'250' },
 images:['https://images.example.com/kente.png'],
 variants:[{ title:'Gold and blue | Large', sku:'KENTE-G-B-L', priceMinor:35000, optionValues:{Size:'Large'} }],
}
test('seller validates independent store, no event reference required',()=>{
 const x=parseStoreDraft(goodStore)
 expect(x.slug).toBe('kente-culture-gh')
 expect(x.description).toBeNull()
})
test('rejects unsafe storefront slugs and non-HTTPS assets',()=>{
 expect(()=>parseStoreDraft({...goodStore,slug:'../../admin'})).toThrow()
 expect(()=>parseStoreDraft({...goodStore,logoUrl:'javascript:alert(1)'})).toThrow()
})
test('product accepts rich specifications, variant prices and image gallery',()=>{
 const x=parseProductDraft(goodProduct)
 expect(x.variants[0].sku).toBe('KENTE-G-B-L')
 expect(JSON.parse(x.specifications).Material).toBe('Cotton weave')
})
test('product rejects duplicate SKU and fake monetary units',()=>{
 expect(()=>parseProductDraft({...goodProduct,variants:[goodProduct.variants[0],{...goodProduct.variants[0],sku:'kente-g-b-l'}]})).toThrow()
 expect(()=>parseProductDraft({...goodProduct,variants:[{...goodProduct.variants[0],priceMinor:7.25}]})).toThrow()
 expect(()=>parseProductDraft({...goodProduct,variants:[{...goodProduct.variants[0],priceMinor:-20}]})).toThrow()
})
test('product rejects hazardous specification values and untrusted image URLs',()=>{
 expect(()=>parseProductDraft({...goodProduct,images:['file:///etc/passwd']})).toThrow()
 expect(()=>parseProductDraft({...goodProduct,specifications:{'X': 'Not enough key letters'}})).toThrow()
})
test('stock adjustment requires idempotency key, reason and whole units',()=>{
 const x=parseStockAdjustment({delta:10,reason:'Received goods from supplier',requestKey:'stock-receipt-20261123'})
 expect(x.delta).toBe(10)
 expect(()=>parseStockAdjustment({...x,delta:2.5})).toThrow()
 expect(()=>parseStockAdjustment({...x,requestKey:'short'})).toThrow()
})
test('stock cannot fall below quantity reserved for buyers',()=>{
 expect(availableStock(20,5)).toBe(15)
 expect(stockChangeAllowed(20,5,-15)).toBe(true)
 expect(stockChangeAllowed(20,5,-16)).toBe(false)
 expect(stockChangeAllowed(0,0,-1)).toBe(false)
})

test('variant price updates reject stock, identity and noninteger price changes',()=>{
  expect(parseVariantPriceChange({priceMinor:1250,expectedPriceMinor:1000})).toEqual({priceMinor:1250,expectedPriceMinor:1000})
  for(const raw of [{priceMinor:0,expectedPriceMinor:1000},{priceMinor:12.5,expectedPriceMinor:1000},
    {priceMinor:1250},{priceMinor:1250,expectedPriceMinor:1000,stockOnHand:999},
    {priceMinor:1250,expectedPriceMinor:1000,ownerId:'other'}])expect(()=>parseVariantPriceChange(raw)).toThrow()
})

test('Ghana region and pickup address are accepted; unsupported geography is rejected',()=>{
 const x=parseStoreDraft({...goodStore,country:'GH',region:'Greater Accra',city:'Accra',pickupAddress:'Example street'})
 expect(x.region).toBe('Greater Accra')
 expect(x.pickupAddress).toBe('Example street')
 expect(()=>parseStoreDraft({...goodStore,country:'US'})).toThrow()
 expect(()=>parseStoreDraft({...goodStore,region:'Unknown'})).toThrow()
})
test('product accepts durable public upload path and rejects traversal',()=>{
 const path='/uploads/cc181bfa-502d-45d1-878c-daf8e78ed3bc.webp'
 expect(JSON.parse(parseProductDraft({...goodProduct,images:[path]}).images)).toEqual([path])
 expect(()=>parseProductDraft({...goodProduct,images:['/uploads/../../secret']})).toThrow()
})

test('store GPS address is normalized, coordinates must be valid and paired',()=>{
 const x=parseStoreDraft({...goodStore,gpsAddress:' ga-123-4567 ',latitude:5.6,longitude:-0.18})
 expect(x.gpsAddress).toBe('GA-123-4567')
 expect(x.latitude).toBe(5.6)
 expect(x.longitude).toBe(-0.18)
 for(const fields of [{latitude:5.6},{latitude:91,longitude:0},{latitude:0,longitude:181},{latitude:'5.6',longitude:0},{gpsAddress:'invalid'}])expect(()=>parseStoreDraft({...goodStore,...fields})).toThrow()
 expect(parseStoreDraft({...goodStore,gpsAddress:'GA-123-4567'}).latitude).toBeNull()
})
test('store uploaded logo survives subsequent edits; unsafe paths denied',()=>{
 const logoUrl='/uploads/cc181bfa-502d-45d1-878c-daf8e78ed3bc.webp'
 expect(parseStoreDraft({...goodStore,logoUrl}).logoUrl).toBe(logoUrl)
 expect(()=>parseStoreDraft({...goodStore,logoUrl:'/uploads/../../secret'})).toThrow()
})

test('product metadata edit cannot change price, stock, SKU or publication',()=>{
 const body={name:'Laptop QA',description:'Verified seller technical description.',brand:'Example',category:'Laptops',specifications:{RAM:'16 GB','Storage type':'SSD'},images:['https://example.test/front.png'],expectedUserId:'owner',expectedRevision:'2026-12-13T22:00:00.000Z'}
 const result=parseProductDetails(body)
 expect(JSON.parse(result.specifications)).toEqual(body.specifications)
 expect(JSON.parse(result.images)).toEqual(body.images)
 expect(result.expectedRevision.toISOString()).toBe(body.expectedRevision)
 for(const change of [{priceMinor:2},{stockOnHand:5},{variants:[]},{status:'ACTIVE'},{sku:'changed'},{expectedRevision:'invalid'},{images:['javascript:alert(1)']}])expect(()=>parseProductDetails({...body,...change})).toThrow()
})
