import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {cataloguePrice} from './catalogue-price'
const variant=(priceMinor:number,active=true,currency='GHS')=>({priceMinor,active,currency})
test('minimum active price and variable-price prefix are independent of ordering',()=>{
 expect(cataloguePrice([variant(200),variant(10,false),variant(100)])).toEqual({minor:100,currency:'GHS',from:true})
 expect(cataloguePrice([variant(100),variant(100)])).toEqual({minor:100,currency:'GHS',from:false})
 expect(cataloguePrice([variant(200,false)])).toBeNull()
 expect(cataloguePrice([variant(100)])).toEqual({minor:100,currency:'GHS',from:false})
})
test('uncomparable or invalid active prices are not displayed as a minimum',()=>{
 for(const rows of [[variant(100),variant(200,true,'USD')],[variant(-1)],[variant(NaN)],[variant(1.5)],[],[variant(100,true,'')]])expect(cataloguePrice(rows)).toBeNull()
})
test('web and native selection policies match exactly',()=>{
 expect(readFileSync(new URL('./catalogue-price.ts',import.meta.url),'utf8')).toBe(readFileSync(new URL('../../../src/lib/catalogue-price.ts',import.meta.url),'utf8'))
})
