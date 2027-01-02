import {test,expect} from 'bun:test'
import type {Prisma} from '@prisma/client'
import {resolveServiceLocality,loadServiceAreaModeration,canonicalServiceArea,mergeModeratedServiceAreas} from './service-location-resolution'
const stored={id:'reviewed-ashaiman',country:'GH',region:'Greater Accra',name:'Ashaiman',latitude:5.69,longitude:-.03,active:true,createdBy:'reviewer',createdAt:new Date()}
function fixture(existing:typeof stored|null=null,byId:typeof stored|null=null){
 const created:unknown[]=[]
 const tx={serviceArea:{findUnique:async()=>byId,findFirst:async()=>existing,findMany:async()=>[existing,byId].filter((a):a is typeof stored=>!!a),create:async({data}: {data:typeof stored})=>{created.push(data);return {...data,active:true}}}} as unknown as Prisma.TransactionClient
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

test('reviewed accent-equivalent anchor cannot be bypassed by the public gazetteer ID',async()=>{
 const accent={...stored,name:'Áshaiman',active:false}
 const created:unknown[]=[]
 const tx={serviceArea:{
  findUnique:async()=>null,
  findFirst:async()=>null, // PostgreSQL case-insensitive equality is not accent folding.
  findMany:async()=>[accent],
  create:async({data}:{data:typeof stored})=>{created.push(data);return {...data,active:true}},
 }} as unknown as Prisma.TransactionClient
 expect(await resolveServiceLocality(tx,'geo-gh-2304121',true)).toBeNull()
 expect(created).toHaveLength(0)
})


test('normalized active review takes precedence, ambiguity and capacity fail closed',async()=>{
 const rows=[{...stored,name:'Áshaiman'},{...stored,id:'inactive',name:'ASHAIMAN',active:false}]
 const tx={serviceArea:{findMany:async()=>rows}} as unknown as Prisma.TransactionClient
 const publicPlace={...stored,id:'geo-gh-2304121',name:'Ashaiman'}
 const state=await loadServiceAreaModeration(tx,[publicPlace])
 expect(canonicalServiceArea(state,publicPlace).status).toBe('BLOCKED')
 expect(mergeModeratedServiceAreas(state,[rows[0]],[publicPlace])).toEqual([])
 const activeTx={serviceArea:{findMany:async()=>[rows[0]]}} as unknown as Prisma.TransactionClient
 const active=await loadServiceAreaModeration(activeTx,[publicPlace])
 expect(mergeModeratedServiceAreas(active,[],[publicPlace]).map(a=>a.id)).toEqual([stored.id])
 const fullTx={serviceArea:{findMany:async()=>Array.from({length:20_001},()=>rows[0])}} as unknown as Prisma.TransactionClient
 expect(await loadServiceAreaModeration(fullTx,[publicPlace])).toBeNull()
 expect(mergeModeratedServiceAreas(null,[],[publicPlace])).toEqual([])
})
test('equivalent names in another region or country never shadow a Ghana anchor',async()=>{
 const other={...stored,name:'Áshaiman',country:'NG',active:false}
 const far={...stored,name:'Áshaiman',region:'Volta',active:false}
 const tx={serviceArea:{findMany:async()=>[other,far]}} as unknown as Prisma.TransactionClient
 const state=await loadServiceAreaModeration(tx,[stored])
 expect(canonicalServiceArea(state,stored).status).toBe('MISSING')
})


test('direct reviewed ID cannot bypass an inactive accent-equivalent anchor',async()=>{
 const accent={...stored,id:'inactive-variant',name:'Áshaiman',active:false}
 const tx={serviceArea:{findUnique:async()=>stored,findMany:async()=>[stored,accent]}} as unknown as Prisma.TransactionClient
 expect(await resolveServiceLocality(tx,stored.id,true)).toBeNull()
})
