import {test,expect} from 'bun:test'
import type {Prisma} from '@prisma/client'
import {resolveServiceLocality} from './service-location-resolution'
const stored={id:'reviewed-ashaiman',country:'GH',region:'Greater Accra',name:'Ashaiman',latitude:5.69,longitude:-.03,active:true,createdBy:'reviewer',createdAt:new Date()}
function fixture(existing:typeof stored|null=null,byId:typeof stored|null=null){
 const created:unknown[]=[]
 const tx={serviceArea:{findUnique:async()=>byId,findFirst:async()=>existing,create:async({data}: {data:typeof stored})=>{created.push(data);return {...data,active:true}}}} as unknown as Prisma.TransactionClient
 return {tx,created}
}
test('public place lookup is read only unless consent requires materialization',async()=>{
 const {tx,created}=fixture()
 expect((await resolveServiceLocality(tx,'geo-gh-2304121'))?.name).toBe('Ashaiman')
 expect(created).toHaveLength(0)
 expect((await resolveServiceLocality(tx,'geo-gh-2304121',true))?.id).toBe('geo-gh-2304121')
 expect(created).toHaveLength(1)
 expect(created[0]).toMatchObject({country:'GH',latitude:5.7,longitude:-.03,createdBy:'public-gazetteer:geonames'})
})
test('reviewed locations take precedence and inactive anchors cannot be bypassed',async()=>{
 const a=fixture(stored)
 expect((await resolveServiceLocality(a.tx,'geo-gh-2304121',true))?.id).toBe(stored.id)
 expect(a.created).toHaveLength(0)
 const b=fixture({...stored,active:false})
 expect(await resolveServiceLocality(b.tx,'geo-gh-2304121',true)).toBeNull()
 expect(b.created).toHaveLength(0)
 const c=fixture(null,{...stored,active:false})
 expect(await resolveServiceLocality(c.tx,stored.id,true)).toBeNull()
 expect(await resolveServiceLocality(fixture().tx,'unknown')).toBeNull()
})
