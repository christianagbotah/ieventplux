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

import { GLB_MAX_BYTES,preflightStaticProductGlb } from './marketplace-glb-preflight'

function glbFixture(mutate?: (model: Record<string, any>) => void): Uint8Array {
 const model: Record<string, any> = {
  asset:{version:'2.0'},buffers:[{byteLength:36}],
  bufferViews:[{buffer:0,byteLength:36}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
  meshes:[{primitives:[{attributes:{POSITION:0}}]}],
  nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0,
 }
 mutate?.(model)
 const raw=new TextEncoder().encode(JSON.stringify(model))
 const length=Math.ceil(raw.length/4)*4
 const out=new Uint8Array(20+length+8+36)
 const view=new DataView(out.buffer)
 view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true)
 view.setUint32(8,out.length,true);view.setUint32(12,length,true)
 view.setUint32(16,0x4e4f534a,true)
 out.fill(32,20,20+length);out.set(raw,20)
 view.setUint32(20+length,36,true);view.setUint32(24+length,0x004e4942,true)
 return out
}
test('GLB preflight accepts a bounded embedded static triangle without authorizing rendering',()=>{
 const bytes=glbFixture()
 expect(preflightStaticProductGlb(bytes)).toEqual({bytes:bytes.length,primitiveCount:1,triangles:1,accessorElements:9,profile:'static-untextured-preflight'})
 const padded=new Uint8Array(bytes.length+8);padded.set(bytes,4)
 expect(preflightStaticProductGlb(padded.subarray(4,4+bytes.length)).triangles).toBe(1)
})
test('GLB preflight rejects malformed and oversized containers',()=>{
 const bytes=glbFixture()
 expect(()=>preflightStaticProductGlb(bytes.subarray(0,-1))).toThrow('GLB')
 expect(()=>preflightStaticProductGlb(new Uint8Array(GLB_MAX_BYTES+1))).toThrow('file size')
 for(const [offset,value] of [[0,0],[4,1],[12,3],[16,0]]){
  const bad=bytes.slice();new DataView(bad.buffer).setUint32(offset,value,true)
  expect(()=>preflightStaticProductGlb(bad)).toThrow('GLB')
 }
 const bad=bytes.slice();bad[20]=255
 expect(()=>preflightStaticProductGlb(bad)).toThrow('malformed JSON')
})
test('GLB preflight rejects external resources and unsupported decoding features',()=>{
 for(const mutate of [
  (m:Record<string, any>)=>{m.buffers[0].uri='https://example.invalid/model.bin'},
  (m:Record<string, any>)=>{m.images=[{bufferView:0,mimeType:'image/png'}]},
  (m:Record<string, any>)=>{m.extensionsUsed=['KHR_draco_mesh_compression']},
  (m:Record<string, any>)=>{m.accessors[0].sparse={count:1}},
  (m:Record<string, any>)=>{m.animations=[]},
 ]){
  expect(()=>preflightStaticProductGlb(glbFixture(mutate))).toThrow('unsupported resource')
 }
})
test('GLB preflight bounds binary spans and geometry before decoding',()=>{
 for(const mutate of [
  (m:Record<string, any>)=>{m.buffers[0].byteLength=999},
  (m:Record<string, any>)=>{m.bufferViews[0].byteOffset=4},
  (m:Record<string, any>)=>{m.accessors[0].count=1000000},
  (m:Record<string, any>)=>{m.accessors[0].count=4},
  (m:Record<string, any>)=>{m.meshes[0].primitives[0].attributes.POSITION=7},
  (m:Record<string, any>)=>{m.meshes[0].primitives[0].mode=1},
  (m:Record<string, any>)=>{m.meshes[0].primitives=Array(129).fill(m.meshes[0].primitives[0])},
 ]){
  expect(()=>preflightStaticProductGlb(glbFixture(mutate))).toThrow('GLB')
 }
})
