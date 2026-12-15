import {preflightStaticProductGlb,GLB_MAX_BYTES} from './marketplace-glb-preflight'
import {prepareStaticProductMesh,type StaticProductMeshPacket} from './marketplace-glb-static-geometry'

type Obj=Record<string,unknown>
type Primitive=StaticProductMeshPacket['meshes'][number][number]&{uv?:number[];texture?:number}
export type ProductTexture={width:number;height:number;rgb:number[]}
export type TexturedProductPacket=Omit<StaticProductMeshPacket,'meshes'>&{meshes:Primitive[][];textures?:ProductTexture[]}
export const MAX_MODEL_TEXTURES=2
export const MAX_TEXTURE_EDGE=128
export const MAX_PNG_INPUT_EDGE=1024
const fail=(reason:string):never=>{throw Error('Embedded product texture: '+reason)}
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:fail('object required')
function list(v:unknown,max:number):unknown[]{if(!Array.isArray(v)||v.length>max)return fail('array limit');return v}
function index(v:unknown,count:number):number{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>=count)return fail('reference');return v}
function only(v:Obj,keys:string[]){if(Object.keys(v).some(k=>!keys.includes(k)))fail('unsupported property');if(v.name!==undefined&&(typeof v.name!=='string'||v.name.length>128))fail('name')}
export function validateTexturePng(input:Uint8Array){
 if(input.length<45||input.length>2*1024*1024)fail('PNG size')
 const data=new DataView(input.buffer,input.byteOffset,input.byteLength)
 if(data.getUint32(0)!==0x89504e47||data.getUint32(4)!==0x0d0a1a0a||data.getUint32(8)!==13||data.getUint32(12)!==0x49484452)fail('PNG header')
 const width=data.getUint32(16),height=data.getUint32(20)
 if(!width||!height||width>MAX_PNG_INPUT_EDGE||height>MAX_PNG_INPUT_EDGE||input[24]!==8||![2,6].includes(input[25])||input[26]!==0||input[27]!==0||input[28]!==0)fail('only bounded non-interlaced RGB/RGBA PNG supported')
 let offset=8,count=0,idat=false,ended=false
 while(offset+12<=input.length){
  const size=data.getUint32(offset),tag=String.fromCharCode(...input.subarray(offset+4,offset+8))
  if(++count>512||size>input.length-offset-12)fail('PNG chunk bounds')
  if(!['IHDR','IDAT','IEND','sRGB','gAMA','cHRM','pHYs','sBIT'].includes(tag))fail('unsupported PNG chunk')
  if(tag==='IHDR'&&offset!==8)fail('duplicate PNG header')
  if(tag==='IDAT')idat=true
  offset+=size+12
  if(tag==='IEND'){if(size!==0||offset!==input.length)fail('PNG trailing data');ended=true;break}
 }
 if(!idat||!ended)fail('incomplete PNG')
 const scale=Math.min(1,MAX_TEXTURE_EDGE/Math.max(width,height))
 return {width,height,targetWidth:Math.max(1,Math.round(width*scale)),targetHeight:Math.max(1,Math.round(height*scale))}
}
export type TextureDecoder=(png:Uint8Array,size:ReturnType<typeof validateTexturePng>)=>Promise<ProductTexture>
/** Reuses the existing strict geometry validator. Only the explicitly inspected
 * image/material/UV fields are removed from the temporary geometry-only GLB.
 * No resource URLs or arbitrary image bytes are included in the saved packet. */
export async function prepareEmbeddedProductMesh(input:Uint8Array,decode:TextureDecoder):Promise<TexturedProductPacket>{
 preflightStaticProductGlb(input,true)
 const data=new DataView(input.buffer,input.byteOffset,input.byteLength)
 const end=20+data.getUint32(12,true),binary=input.subarray(end+8)
 const root=obj(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(input.subarray(20,end))))
 if(root.images===undefined&&root.textures===undefined&&root.samplers===undefined)return prepareStaticProductMesh(input)
 const images=list(root.images,MAX_MODEL_TEXTURES),textures=list(root.textures,MAX_MODEL_TEXTURES)
 if(!images.length||!textures.length)fail('embedded images and textures required')
 const views=list(root.bufferViews,256).map(obj),accessors=list(root.accessors,256).map(obj)
 const samplers=list(root.samplers??[],MAX_MODEL_TEXTURES)
 for(const row of samplers){
  const s=obj(row);only(s,['name','magFilter','minFilter','wrapS','wrapT'])
  if(s.magFilter!==undefined&&s.magFilter!==9729||s.minFilter!==undefined&&s.minFilter!==9729||s.wrapS!==undefined&&s.wrapS!==33071||s.wrapT!==undefined&&s.wrapT!==33071)fail('only linear clamp texture sampling supported')
 }
 const imageBytes=images.map(row=>{
  const image=obj(row);only(image,['name','bufferView','mimeType'])
  if(image.mimeType!=='image/png')fail('embedded PNG required')
  const id=index(image.bufferView,views.length),v=views[id]
  if(v.byteStride!==undefined||v.target!==undefined||accessors.some(a=>a.bufferView===id))fail('image view overlaps geometry use')
  const start=Number(v.byteOffset??0),length=Number(v.byteLength)
  const bytes=binary.subarray(start,start+length)
  return {bytes,size:validateTexturePng(bytes)}
 })
 const sources=textures.map(row=>{const t=obj(row);only(t,['name','source','sampler']);if(t.sampler!==undefined)index(t.sampler,samplers.length);return index(t.source,images.length)})
 const materials=list(root.materials??[],64).map(row=>{
  const m=obj(row)
  if(m.pbrMetallicRoughness===undefined)return null
  const pbr=obj(m.pbrMetallicRoughness),raw=pbr.baseColorTexture
  if(raw===undefined)return null
  const t=obj(raw);only(t,['index','texCoord'])
  if(t.texCoord!==undefined&&t.texCoord!==0)fail('only TEXCOORD_0 supported')
  const id=index(t.index,textures.length);delete pbr.baseColorTexture
  return id
 })
 const used=new Set<number>()
 let uvVertices=0
 const bindings=list(root.meshes,64).map(row=>list(obj(row).primitives,128).map(value=>{
  const p=obj(value),attrs=obj(p.attributes)
  const texture=p.material===undefined?null:materials[index(p.material,materials.length)]
  const rawUV=attrs.TEXCOORD_0
  if(texture===null||texture===undefined){if(rawUV!==undefined)fail('unused texture coordinates');return null}
  const a=accessors[index(rawUV,accessors.length)],v=views[index(a.bufferView,views.length)]
  const position=accessors[index(attrs.POSITION,accessors.length)]
  if(a.type!=='VEC2'||a.componentType!==5126||a.normalized!==undefined&&a.normalized!==false||a.count!==position.count||v.target===34963)fail('UV accessor')
  uvVertices+=Number(a.count)
  if(uvVertices>200000)fail('UV vertex budget')
  const uv:number[]=[],start=Number(v.byteOffset??0)+Number(a.byteOffset??0),stride=Number(v.byteStride??8)
  const raw=new DataView(binary.buffer,binary.byteOffset,binary.byteLength)
  for(let i=0;i<Number(a.count);i++)for(let d=0;d<2;d++){
   const coord=raw.getFloat32(start+i*stride+4*d,true)
   if(!Number.isFinite(coord)||coord<0||coord>1)fail('UV outside supported range')
   uv.push(coord)
  }
  delete attrs.TEXCOORD_0;used.add(texture)
  return {texture,uv}
 }))
 if(used.size!==textures.length||new Set(sources).size!==images.length)fail('unused texture or image')
 delete root.images;delete root.textures;delete root.samplers
 const json=new TextEncoder().encode(JSON.stringify(root)),length=Math.ceil(json.length/4)*4
 const rewritten=new Uint8Array(28+length+binary.length)
 if(rewritten.length>GLB_MAX_BYTES)fail('geometry budget')
 const header=new DataView(rewritten.buffer)
 header.setUint32(0,0x46546c67,true);header.setUint32(4,2,true);header.setUint32(8,rewritten.length,true);header.setUint32(12,length,true);header.setUint32(16,0x4e4f534a,true)
 rewritten.fill(32,20,20+length);rewritten.set(json,20);header.setUint32(20+length,binary.length,true);header.setUint32(24+length,0x004e4942,true);rewritten.set(binary,28+length)
 const packet:TexturedProductPacket=prepareStaticProductMesh(rewritten)
 for(let m=0;m<packet.meshes.length;m++)for(let p=0;p<packet.meshes[m].length;p++)Object.assign(packet.meshes[m][p],bindings[m][p]??{})
 const decoded:ProductTexture[]=[]
 for(const {bytes,size} of imageBytes){
  const t=await decode(bytes,size)
  if(t.width!==size.targetWidth||t.height!==size.targetHeight||!Array.isArray(t.rgb)||t.rgb.length!==t.width*t.height*3||t.rgb.some(v=>!Number.isInteger(v)||v<0||v>255))fail('decoded texture bounds')
  decoded.push(t)
 }
 packet.textures=sources.map(i=>decoded[i])
 return packet
}
