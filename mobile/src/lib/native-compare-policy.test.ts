import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {toggleCompareId,verifiedCompareRows,comparePrice} from './native-compare-policy'
test('selection has unique IDs, at most three, and removes selected entries',()=>{
 const ids=['event-id-1','event-id-2','event-id-3']
 expect(toggleCompareId(ids,'event-id-4')).toEqual(ids)
 expect(toggleCompareId(ids,'event-id-2')).toEqual(['event-id-1','event-id-3'])
 expect(toggleCompareId([],'bad')).toEqual([])
 expect(toggleCompareId([],'event-id-1')).toEqual(['event-id-1'])
})
test('comparison never renders unrequested or duplicate responses',()=>{
 const a={id:'event-id-1'},b={id:'event-id-2'}
 expect(verifiedCompareRows([a.id,b.id],[b,{id:'unrequested'},b,a])).toEqual([a,b])
 expect(verifiedCompareRows([a.id,b.id],[b])).toEqual([b])
})
test('prices keep original currencies and do not invent free entry',()=>{
 const fmt=(n:number,c:string)=>c+':'+n
 expect(comparePrice([],fmt)).toBe('View ticket options')
 expect(comparePrice([{priceMinor:0}],fmt)).toBe('Free')
 expect(comparePrice([{priceMinor:0},{priceMinor:100}],fmt)).toBe('Free & paid')
 expect(comparePrice([{priceMinor:100,currency:'USD'},{priceMinor:200,currency:'GHS'}],fmt)).toBe('View ticket prices')
 expect(comparePrice([{priceMinor:100},{priceMinor:200}],fmt)).toBe('From GHS:100')
 expect(comparePrice([{priceMinor:100,currency:'USD'}],fmt)).toBe('USD:100')
})
test('native and server public comparison identifier rules stay identical',()=>{
 expect(readFileSync(new URL('./public-event-compare.ts',import.meta.url),'utf8')).toBe(readFileSync(new URL('../../../src/server/public-event-compare.ts',import.meta.url),'utf8'))
})
test('native comparison uses shared attribute rows to keep values aligned',()=>{
 const source=readFileSync(new URL('../screens/EventCompareScreen.tsx',import.meta.url),'utf8')
 expect(source).toContain('fields.map(field=><View key={field.title} style={s.tableRow}>{compared.map')
 expect(source).toContain("tableRow:{flexDirection:'row',alignItems:'stretch'")
})
