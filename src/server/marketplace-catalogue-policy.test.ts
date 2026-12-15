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

function glbFixture(mutate?: (model: Record<string, any>) => void, binaryLength=36): Uint8Array {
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
 const out=new Uint8Array(20+length+8+binaryLength)
 const view=new DataView(out.buffer)
 view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true)
 view.setUint32(8,out.length,true);view.setUint32(12,length,true)
 view.setUint32(16,0x4e4f534a,true)
 out.fill(32,20,20+length);out.set(raw,20)
 view.setUint32(20+length,binaryLength,true);view.setUint32(24+length,0x004e4942,true)
 view.setFloat32(28+length+12,1,true);view.setFloat32(28+length+28,1,true)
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

import { validateStaticProductGeometry, prepareStaticProductMesh } from './marketplace-glb-static-geometry'

function indexedGlb(indexValue: number) {
 const bytes=glbFixture(m=>{
  m.buffers[0].byteLength=39
  m.bufferViews.push({buffer:0,byteOffset:36,byteLength:3})
  m.accessors.push({bufferView:1,componentType:5121,count:3,type:'SCALAR'})
  m.meshes[0].primitives[0].indices=1
 },40)
 const start=28+new DataView(bytes.buffer).getUint32(12,true)+36
 bytes[start]=indexValue;bytes[start+1]=0;bytes[start+2]=1
 return bytes
}
test('strict GLB geometry profile admits bounded static meshes and index references',()=>{
 const result=validateStaticProductGeometry(glbFixture())
 expect(result.vertices).toBe(3)
 expect(result.nodes).toBe(1)
 expect(result.semanticProfile).toBe('static-geometry-v1')
 expect(validateStaticProductGeometry(indexedGlb(2)).triangles).toBe(1)
 expect(()=>validateStaticProductGeometry(indexedGlb(3))).toThrow('index outside vertex range')
})
test('strict GLB validation rejects unbounded decoded positions and forged accessor bounds',()=>{
 const bytes=glbFixture()
 const start=28+new DataView(bytes.buffer).getUint32(12,true)
 for(const value of [Infinity,NaN,10001]){
  const bad=bytes.slice()
  new DataView(bad.buffer).setFloat32(start,value,true)
  expect(()=>validateStaticProductGeometry(bad)).toThrow('GLB semantic validation')
 }
 expect(()=>validateStaticProductGeometry(glbFixture(m=>{m.accessors[0].min=[1,0,0]}))).toThrow('bounds mismatch')
})
test('strict GLB validation rejects ambiguous scenes, instancing and invalid references',()=>{
 for(const mutate of [
  (m:Record<string,any>)=>{m.nodes[0].children=[0]},
  (m:Record<string,any>)=>{m.nodes.push({mesh:0});m.scenes[0].nodes.push(1)},
  (m:Record<string,any>)=>{m.nodes.push({})},
  (m:Record<string,any>)=>{m.scenes[0].nodes=[0,0]},
  (m:Record<string,any>)=>{m.nodes[0].mesh=1},
  (m:Record<string,any>)=>{m.scenes.push({nodes:[0]})},
  (m:Record<string,any>)=>{m.nodes[0].scale=[10000,10000,10000]},
  (m:Record<string,any>)=>{m.nodes[0].rotation=[0,0,0,0]},
  (m:Record<string,any>)=>{m.meshes[0].primitives[0].material=9},
  (m:Record<string,any>)=>{m.materials=[{pbrMetallicRoughness:{baseColorFactor:[2,0,0,1]}}]},
  (m:Record<string,any>)=>{m.accessors[0].normalized=true},
 ]){
  expect(()=>validateStaticProductGeometry(glbFixture(mutate))).toThrow('GLB semantic validation')
 }
})

test('preflight does not resolve accessor types through object prototype or coercion',()=>{
 for(const bad of ['toString','valueOf',['VEC3'],null]){
  const bytes=glbFixture(m=>{m.accessors.push({...m.accessors[0],type:bad})})
  expect(()=>preflightStaticProductGlb(bytes)).toThrow('unsupported accessor format')
 }
})
test('viewer packet contains only decoded numeric geometry and bounded scene transforms',()=>{
 const packet=prepareStaticProductMesh(glbFixture(m=>{
  m.asset.generator='Untrusted seller metadata'
  m.nodes[0].name='Private product name'
  m.nodes[0].translation=[1,2,3]
  m.materials=[{pbrMetallicRoughness:{baseColorFactor:[0.2,0.4,0.6,1]},doubleSided:true}]
  m.meshes[0].primitives[0].material=0
 }))
 expect(packet.meshes[0][0]).toEqual({positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2],baseColor:[0.2,0.4,0.6,1],doubleSided:true})
 expect(packet.nodes).toEqual([{mesh:0,children:[],translation:[1,2,3],rotation:[0,0,0,1]}])
 expect(packet.roots).toEqual([0])
 expect(JSON.stringify(packet)).not.toContain('Untrusted seller metadata')
 expect(JSON.stringify(packet)).not.toContain('Private product name')
 expect(prepareStaticProductMesh(indexedGlb(2)).meshes[0][0].indices).toEqual([2,0,1])
 expect(()=>prepareStaticProductMesh(indexedGlb(3))).toThrow('index outside vertex range')
})

import {MAX_SAVED_MODEL_BYTES,prepareSavedProductModel,parseModelPublication,readBoundedModelBody} from './marketplace-static-model-policy'
test('persistent preview stores only bounded sanitized mesh, not original GLB metadata',async()=>{
 const raw=glbFixture(m=>{m.asset.generator='private original metadata'})
 const saved=await prepareSavedProductModel(raw)
 expect(saved.length).toBeLessThanOrEqual(MAX_SAVED_MODEL_BYTES)
 const json=new TextDecoder().decode(saved)
 expect(json).not.toContain('private original metadata')
 expect(JSON.parse(json).meshes[0][0].indices).toEqual([0,1,2])
 await expect(prepareSavedProductModel(new Uint8Array(MAX_SAVED_MODEL_BYTES+1))).rejects.toThrow('2 MB')
 await expect(prepareSavedProductModel(indexedGlb(3))).rejects.toThrow('self-contained static GLB')
})
test('model publication requires an explicit boolean and exact revision fence',()=>{
 const data={expectedUserId:'owner',expectedProductRevision:'2026-12-14T00:00:00.000Z',expectedModelRevision:'12345678-1234-4234-8234-123456789abc',published:true}
 expect(parseModelPublication(data).published).toBe(true)
 for(const change of [{published:'true'},{expectedModelRevision:'none'},{expectedProductRevision:'invalid'},{status:'PUBLISHED'}])expect(()=>parseModelPublication({...data,...change})).toThrow()
})
test('saved model request reader bounds real bytes and checks declared length',async()=>{
 const stream=(bytes:Uint8Array)=>new ReadableStream<Uint8Array>({start(controller){controller.enqueue(bytes);controller.close()}})
 const raw=glbFixture()
 expect(await readBoundedModelBody(stream(raw),String(raw.length))).toEqual(Uint8Array.from(raw))
 expect(await readBoundedModelBody(stream(raw),null)).toEqual(Uint8Array.from(raw))
 await expect(readBoundedModelBody(stream(raw),'28')).rejects.toThrow()
 await expect(readBoundedModelBody(stream(new Uint8Array(MAX_SAVED_MODEL_BYTES+1)),null)).rejects.toThrow()
})

import sharp from 'sharp'
import {prepareEmbeddedProductMesh,validateTexturePng} from './marketplace-embedded-textures'
import {decodeServerProductTexture} from './marketplace-texture-decoder'
async function texturedFixture(change?:(m:Record<string,any>)=>void){
 const png=await sharp({create:{width:2,height:2,channels:3,background:'#20a040'}}).png().toBuffer()
 const length=60+png.length,padded=Math.ceil(length/4)*4
 const bytes=glbFixture(m=>{
  m.buffers[0].byteLength=length
  m.bufferViews.push({buffer:0,byteOffset:36,byteLength:24},{buffer:0,byteOffset:60,byteLength:png.length})
  m.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'})
  m.images=[{bufferView:2,mimeType:'image/png'}]
  m.textures=[{source:0}]
  m.materials=[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]
  m.meshes[0].primitives[0].attributes.TEXCOORD_0=1
  m.meshes[0].primitives[0].material=0
  change?.(m)
 },padded)
 const offset=28+new DataView(bytes.buffer).getUint32(12,true)
 const view=new DataView(bytes.buffer)
 ;[0,0,1,0,0,1].forEach((v,i)=>view.setFloat32(offset+36+4*i,v,true))
 bytes.set(png,offset+60)
 return bytes
}
test('embedded PNG and UV mapping produce real RGB texture packets without retaining original files',async()=>{
 const bytes=await texturedFixture()
 expect(()=>preflightStaticProductGlb(bytes)).toThrow()
 const packet=await prepareEmbeddedProductMesh(bytes,decodeServerProductTexture)
 expect(packet.meshes[0][0].texture).toBe(0)
 expect(packet.meshes[0][0].uv).toEqual([0,0,1,0,0,1])
 expect(packet.textures).toEqual([{width:2,height:2,rgb:[32,160,64,32,160,64,32,160,64,32,160,64]}])
 const saved=JSON.parse(new TextDecoder().decode(await prepareSavedProductModel(bytes)))
 expect(saved.textures).toEqual(packet.textures)
 expect(saved.images).toBeUndefined()
})
test('texture admission rejects remote maps, wrong references, unsupported sampling and oversized headers',async()=>{
 for(const change of [
  (m:Record<string,any>)=>{m.images[0].uri='https://example.invalid/texture.png'},
  (m:Record<string,any>)=>{m.images[0].bufferView=0},
  (m:Record<string,any>)=>{m.textures[0].source=9},
  (m:Record<string,any>)=>{m.materials[0].pbrMetallicRoughness.baseColorTexture.texCoord=1},
  (m:Record<string,any>)=>{m.samplers=[{wrapS:10497}];m.textures[0].sampler=0},
 ]){
  const bytes=await texturedFixture(change)
  await expect(prepareEmbeddedProductMesh(bytes,decodeServerProductTexture)).rejects.toThrow()
 }
 const png=Uint8Array.from(await sharp({create:{width:2,height:2,channels:3,background:'#20a040'}}).png().toBuffer())
 new DataView(png.buffer).setUint32(16,4096)
 expect(()=>validateTexturePng(png)).toThrow()
})

import {parseModelOrigin,requireApproximationReview} from './marketplace-static-model-policy'
test('model provenance is a declaration, not platform verification, and AI publication requires review',()=>{
 expect(parseModelOrigin(null)).toBe('UNDECLARED')
 expect(parseModelOrigin('AI_ASSISTED')).toBe('AI_ASSISTED')
 expect(parseModelOrigin('SELLER_SUPPLIED')).toBe('SELLER_SUPPLIED')
 expect(()=>parseModelOrigin('VERIFIED_BY_PLATFORM')).toThrow()
 expect(()=>requireApproximationReview('AI_ASSISTED',true,false)).toThrow('Review the AI approximation')
 expect(()=>requireApproximationReview('AI_ASSISTED',true,true)).not.toThrow()
 expect(()=>requireApproximationReview('AI_ASSISTED',false,false)).not.toThrow()
 expect(()=>requireApproximationReview('SELLER_SUPPLIED',true,false)).not.toThrow()
 const data={expectedUserId:'owner',expectedProductRevision:'2026-12-14T00:00:00.000Z',expectedModelRevision:'12345678-1234-4234-8234-123456789abc',published:true}
 expect(parseModelPublication(data).reviewedApproximation).toBe(false)
 expect(parseModelPublication({...data,reviewedApproximation:true}).reviewedApproximation).toBe(true)
 expect(()=>parseModelPublication({...data,reviewedApproximation:'true'})).toThrow()
})

import {readBoundedPublication,MAX_PUBLICATION_BYTES} from './marketplace-static-model-policy'
test('publication JSON is bounded before decoding, even without Content-Length',async()=>{
 const data={expectedUserId:'owner',expectedProductRevision:'2026-12-14T00:00:00.000Z',expectedModelRevision:'12345678-1234-4234-8234-123456789abc',published:true,reviewedApproximation:true}
 const bytes=new TextEncoder().encode(JSON.stringify(data))
 const stream=(...chunks:Uint8Array[])=>new ReadableStream<Uint8Array>({start(c){chunks.forEach(chunk=>c.enqueue(chunk));c.close()}})
 expect((await readBoundedPublication(stream(bytes),String(bytes.length))).published).toBe(true)
 expect((await readBoundedPublication(stream(bytes.slice(0,5),bytes.slice(5)),null)).reviewedApproximation).toBe(true)
 await expect(readBoundedPublication(stream(bytes),String(bytes.length+1))).rejects.toThrow()
 await expect(readBoundedPublication(stream(bytes),'1')).rejects.toThrow()
 await expect(readBoundedPublication(stream(new Uint8Array(MAX_PUBLICATION_BYTES+1)),null)).rejects.toThrow()
 await expect(readBoundedPublication(stream(bytes),String(MAX_PUBLICATION_BYTES+1))).rejects.toThrow()
 await expect(readBoundedPublication(stream(new Uint8Array([0xff])),null)).rejects.toThrow()
 await expect(readBoundedPublication(stream(new TextEncoder().encode('{"published":')),null)).rejects.toThrow()
})

import {boundedBytes,createReconstructionProvider,parseReconstructionApproval,providerModelUrl,reconstructionAuditId,readReconstructionImages} from './marketplace-ai-reconstruction'
test('AI reconstruction approval is exact, time-bounded and single-use keyed',()=>{
 const a={id:'approval-1',ownerId:'seller-a',productId:'product-a',productRevision:'2026-12-14T00:00:00.000Z',modelRevision:'none',expiresAt:new Date(Date.now()+3600000).toISOString()}
 expect(parseReconstructionApproval(JSON.stringify(a))).toEqual(a)
 expect(parseReconstructionApproval(JSON.stringify({...a,expiresAt:new Date(Date.now()-1).toISOString()}))).toBeNull()
 expect(parseReconstructionApproval(JSON.stringify({...a,modelRevision:'anything'}))).toBeNull()
 expect(reconstructionAuditId(a.id,'reservation')).toBe(reconstructionAuditId(a.id,'reservation'))
 expect(reconstructionAuditId(a.id,'reservation')).not.toBe(reconstructionAuditId(a.id,'receipt'))
})
test('AI provider adapter uses only fixed origins, verifies task identity and never forwards the secret to model assets',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[]
 const mock=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input);calls.push({url,init})
  if(url.endsWith('/multi-image-to-3d'))return Response.json({id:'task-1'})
  if(url.endsWith('/tasks/task-1'))return Response.json({id:'task-1',type:'multi-image-to-3d',status:'SUCCEEDED',output:{model_urls:{glb:'https://assets.meshy.ai/tasks/task-1/model.glb?token=synthetic'}}})
  return new Response(new Uint8Array([1,2,3]))
 }) as typeof fetch
 const provider=createReconstructionProvider('synthetic-test-key',mock)
 expect(await provider.start(['data:image/jpeg;base64,AAAA'])).toBe('task-1')
 const result=await provider.status('task-1')
 expect(result.status).toBe('SUCCEEDED')
 expect(await provider.model(result.modelUrl!)).toEqual(new Uint8Array([1,2,3]))
 expect(calls.map(c=>c.url)).toEqual(['https://api.meshy.ai/openapi/v2/multi-image-to-3d','https://api.meshy.ai/openapi/v2/tasks/task-1','https://assets.meshy.ai/tasks/task-1/model.glb?token=synthetic'])
 expect(new Headers(calls[2].init?.headers).has('authorization')).toBe(false)
 expect(calls.every(c=>c.init?.redirect==='error')).toBe(true)
 for(const url of ['http://assets.meshy.ai/a.glb','https://assets.meshy.ai.evil.invalid/a.glb','https://user@assets.meshy.ai/a.glb','https://127.0.0.1/a.glb','https://assets.meshy.ai/a.png'])expect(()=>providerModelUrl(url)).toThrow()
 await expect(provider.status('../other')).rejects.toThrow()
 await expect(boundedBytes(new Response(new Uint8Array(5)).body,null,4)).rejects.toThrow()
})
test('AI reconstruction rejects absent consent, remote URLs and invalid encoded photos',async()=>{
 for(const v of [{consent:false,images:['data:image/png;base64,AAAA']},{consent:true,images:['https://example.invalid/image.png']},{consent:true,images:['data:image/png;base64,AAAA']}]){
  await expect(readReconstructionImages(new Response(JSON.stringify(v)).body,null)).rejects.toThrow()
 }
})

test('AI reconstruction actually decodes and resizes authorized photos and strips metadata',async()=>{
 const png=await sharp({create:{width:1000,height:500,channels:3,background:'#ca7855'}}).png().withMetadata({orientation:1}).toBuffer()
 const data='data:image/png;base64,'+png.toString('base64')
 const result=await readReconstructionImages(new Response(JSON.stringify({consent:true,images:[data]})).body,null)
 expect(result.photos.length).toBe(1)
 expect(result.hashes[0]).toMatch(/^[a-f0-9]{64}$/)
 expect(result.photos[0].startsWith('data:image/jpeg;base64,')).toBe(true)
 const bytes=Buffer.from(result.photos[0].split(',')[1],'base64'),meta=await sharp(bytes).metadata()
 expect(meta.width).toBe(768);expect(meta.height).toBe(384)
 expect(meta.exif).toBeUndefined();expect(meta.format).toBe('jpeg')
 const disguised='data:image/webp;base64,'+png.toString('base64')
 await expect(readReconstructionImages(new Response(JSON.stringify({consent:true,images:[disguised]})).body,null)).rejects.toThrow()
 const tiny=await sharp({create:{width:16,height:16,channels:3,background:'#fff'}}).jpeg().toBuffer()
 await expect(readReconstructionImages(new Response(JSON.stringify({consent:true,images:['data:image/jpeg;base64,'+tiny.toString('base64')]})).body,null)).rejects.toThrow()
 const narrow=await sharp({create:{width:2000,height:32,channels:3,background:'#fff'}}).jpeg().toBuffer()
 await expect(readReconstructionImages(new Response(JSON.stringify({consent:true,images:['data:image/jpeg;base64,'+narrow.toString('base64')]})).body,null)).rejects.toThrow()
})
test('AI generation uses a single geometry-only request and holds uncertain responses',async()=>{
 let calls=0
 const mock=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  calls++;expect(String(input)).toBe('https://api.meshy.ai/openapi/v2/multi-image-to-3d')
  const body=JSON.parse(String(init?.body))
  expect(body).toEqual({image_urls:['synthetic'],ai_model:'meshy-7.5',should_texture:false,should_remesh:true,topology:'triangle',target_polycount:600,target_formats:['glb'],image_enhancement:false,auto_size:false,moderation:true})
  throw Error('Synthetic lost provider response')
 }) as unknown as typeof fetch
 await expect(createReconstructionProvider('synthetic',mock).start(['synthetic'])).rejects.toThrow('Do not retry')
 expect(calls).toBe(1)
})
