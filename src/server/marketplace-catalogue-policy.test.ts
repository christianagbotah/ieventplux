import { expect,test } from 'bun:test'
import { catalogueCursor,catalogueSearch,decodeCatalogueCursor } from './marketplace-catalogue-policy'

test('bounds product search and matches name, category or seller with literal wildcard characters',()=>{
 const search=catalogueSearch('  50%_\\ off  ')
 const contains={ contains:'50\\%\\_\\\\ off',mode:'insensitive' as const }
 expect(search).toEqual({OR:[{name:contains},{category:contains},{store:{name:contains}}]})
 expect(catalogueSearch('   ')).toEqual({})
 expect(catalogueSearch('a'.repeat(160)).OR?.[0]).toEqual({name:{contains:'a'.repeat(90),mode:'insensitive'}})
})
test('cursor is validated and seeks by timestamp and ID without requiring the anchor row',()=>{
 const createdAt=new Date('2026-12-13T12:45:11.417Z')
 const cursor=catalogueCursor({createdAt,id:'product-1'})
 expect(decodeCatalogueCursor(cursor)).toEqual({OR:[{createdAt:{lt:createdAt}},{createdAt,id:{lt:'product-1'}}]})
 expect(decodeCatalogueCursor(null)).toEqual({})
 for(const bad of ['', 'not-a-date~product', '2026-02-30T12:00:00.000Z~prod', '2026-12-13T12:45:11.417Z~a/b','x'.repeat(200)]) expect(decodeCatalogueCursor(bad)).toBeNull()
})
