import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const s=readFileSync(new URL('./public-product-teasers.ts',import.meta.url),'utf8')
test('public product teasers bound rows and variant projection, not private catalogue or stock',()=>{
 for(const text of ["status:'ACTIVE',deletedAt:null,store:{status:'ACTIVE',deletedAt:null}","variants:{some:{active:true}}","where:{active:true}","take:1,select:{priceMinor:true,currency:true,active:true}","take:12","{createdAt:'desc'},{id:'desc'}"])expect(s).toContain(text)
 for(const text of ['ownerId','stockOnHand','stockReserved','pickupAddress'])expect(s).not.toContain(text)
})
