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

import {decodeStaticViewerMesh,changeViewerCamera,initialViewerCamera} from './static-product-viewer'
function viewerFixture(){
 return {meshes:[[{positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2],baseColor:[0.2,0.4,0.6,1],doubleSided:true}]],nodes:[{mesh:0,children:[] as number[],translation:[0,0,0],rotation:[0,0,0,1]}],roots:[0]}
}
test('static preview decodes and normalizes actual geometry with colour and draw groups',()=>{
 const packet=viewerFixture(),mesh=decodeStaticViewerMesh(packet)
 expect(mesh.triangleCount).toBe(1)
 expect(mesh.vertices.length).toBe(27)
 expect(mesh.groups).toEqual([{first:0,count:3,doubleSided:true}])
 expect(mesh.vertices[3]).toBeCloseTo(.2)
 expect(mesh.vertices[4]).toBeCloseTo(.4)
 expect(mesh.vertices[5]).toBeCloseTo(.6)
 expect(mesh.vertices[8]).toBeCloseTo(1)
 expect(Math.hypot(...Array.from(mesh.vertices.slice(0,3)))).toBeCloseTo(1)
 packet.nodes[0].translation=[100,200,300]
 expect(Array.from(decodeStaticViewerMesh(packet).vertices)).toEqual(Array.from(mesh.vertices))
})
test('static preview bounds malformed packets independently of server validation',()=>{
 for(const mutate of [
  (p:ReturnType<typeof viewerFixture>)=>{p.meshes[0][0].indices=[0,1,3]},
  (p:ReturnType<typeof viewerFixture>)=>{p.meshes[0][0].positions[0]=NaN},
  (p:ReturnType<typeof viewerFixture>)=>{p.meshes[0][0].positions.fill(0)},
  (p:ReturnType<typeof viewerFixture>)=>{p.nodes[0].children=[0]},
  (p:ReturnType<typeof viewerFixture>)=>{p.nodes[0].rotation=[0,0,0,0]},
  (p:ReturnType<typeof viewerFixture>)=>{p.roots=[0,0]},
  (p:ReturnType<typeof viewerFixture>)=>{p.meshes[0][0].indices=Array(150003).fill(0)},
 ]){
  const packet=viewerFixture();mutate(packet)
  expect(()=>decodeStaticViewerMesh(packet)).toThrow('Unsupported or invalid 3D preview')
 }
})
test('preview applies bounded orbit camera controls and reset defaults',()=>{
 expect(changeViewerCamera(initialViewerCamera,{yaw:-60,pitch:1000,zoom:1000})).toEqual({yaw:330,pitch:85,zoom:2.5})
 expect(changeViewerCamera(initialViewerCamera,{yaw:NaN,pitch:-1000,zoom:-1000})).toEqual({yaw:30,pitch:-85,zoom:.6})
 expect(initialViewerCamera).toEqual({yaw:30,pitch:20,zoom:1})
})

test('web viewer maps a bounded embedded RGB texture to indexed UVs',()=>{
 const fixture=viewerFixture()
 const packet={...fixture,meshes:[[{...fixture.meshes[0][0],uv:[0,0,1,0,0,1],texture:0}]],textures:[{width:2,height:1,rgb:[255,0,0,0,255,0]}]}
 const decoded=decodeStaticViewerMesh(packet)
 expect(Array.from(decoded.uv!)).toEqual([0,0,1,0,0,1])
 expect(decoded.groups[0].texture).toBe(0)
 expect(Array.from(decoded.textures![0].rgb)).toEqual([255,0,0,0,255,0])
 expect(()=>decodeStaticViewerMesh({...packet,textures:[{width:2,height:1,rgb:[255]}]})).toThrow()
 expect(()=>decodeStaticViewerMesh({...packet,textures:[{width:2,height:1,rgb:[256,0,0,0,255,0]}]})).toThrow()
 expect(()=>decodeStaticViewerMesh({...packet,meshes:[[{...packet.meshes[0][0],texture:9}]]})).toThrow()
 expect(()=>decodeStaticViewerMesh({...packet,meshes:[[{...packet.meshes[0][0],uv:[0,0,2,0,0,1]}]]})).toThrow()
})
