/**
 * Preliminary admission for an intentionally narrow, untextured static GLB pilot.
 * Not a complete glTF validator and NOT authorization to store, publish or render.
 * A full semantic/geometry validator and isolated renderer are separate gates.
 */
export const GLB_MAX_BYTES = 8 * 1024 * 1024
const MAX_JSON = 256 * 1024
const MAX_ENTRIES = 20000
const MAX_ACCESSOR_ELEMENTS = 600000
const MAX_TOTAL_ELEMENTS = 1200000
const MAX_PRIMITIVES = 128
type Obj = Record<string, unknown>
function fail(reason: string): never { throw new Error('GLB preflight: ' + reason) }
function object(value: unknown): Obj {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('expected object')
  return value as Obj
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return fail('invalid integer or budget exceeded')
  return value
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) return fail('invalid array or budget exceeded')
  return value
}
const forbidden = new Set(['uri','extensions','extensionsUsed','extensionsRequired','extras','__proto__','constructor','prototype','sparse','images','textures','samplers','skins','animations','targets','weights','cameras'])
export function preflightStaticProductGlb(input: Uint8Array, embeddedTextureProfile=false) {
  if (input.byteLength < 28 || input.byteLength > GLB_MAX_BYTES) fail('file size')
  const data = new DataView(input.buffer, input.byteOffset, input.byteLength)
  if (data.getUint32(0,true) !== 0x46546c67 || data.getUint32(4,true) !== 2 || data.getUint32(8,true) !== input.byteLength) fail('GLB version or length')
  const jsonLength = data.getUint32(12,true)
  if (!jsonLength || jsonLength > MAX_JSON || jsonLength % 4 || data.getUint32(16,true) !== 0x4e4f534a || 20+jsonLength+8 > input.byteLength) fail('JSON chunk')
  const offset=20+jsonLength
  const binaryLength=data.getUint32(offset,true)
  if (!binaryLength || binaryLength % 4 || data.getUint32(offset+4,true)!==0x004e4942 || offset+8+binaryLength!==input.byteLength) fail('BIN chunk or unexpected trailing chunk')
  let parsed: unknown
  try { parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(input.subarray(20,offset))) }
  catch { return fail('malformed JSON') }
  // Iterative traversal bounds nested metadata and rejects all external-resource
  // and extension mechanisms. No decoding, fetching or execution happens here.
  const stack: {value:unknown;depth:number}[]=[{value:parsed,depth:0}]
  let visited=0
  while(stack.length) {
    const {value,depth}=stack.pop()!
    if (++visited>MAX_ENTRIES || depth>24) fail('JSON complexity')
    if (value && typeof value==='object') {
      if (Array.isArray(value)) {
        if (value.length>MAX_ENTRIES-visited-stack.length) fail('JSON complexity')
        for(const child of value) stack.push({value:child,depth:depth+1})
      } else {
        const entries=Object.entries(object(value))
        if (entries.length>MAX_ENTRIES-visited-stack.length) fail('JSON complexity')
        for(const [key,child] of entries) {
          if (forbidden.has(key)&&!(embeddedTextureProfile&&['images','textures','samplers'].includes(key))) fail('unsupported resource or feature: '+key)
          stack.push({value:child,depth:depth+1})
        }
      }
    }
    if (typeof value==='number'&&!Number.isFinite(value)) fail('non-finite number')
  }
  const root=object(parsed)
  if (object(root.asset).version!=='2.0') fail('asset version')
  const buffers=list(root.buffers,1)
  if(buffers.length!==1) fail('one embedded buffer required')
  const declared=integer(object(buffers[0]).byteLength,1,binaryLength)
  if(binaryLength-declared>3) fail('buffer length mismatch')
  const views=list(root.bufferViews,256).map(value=>{
    const view=object(value)
    if(view.buffer!==0) fail('external buffer')
    const start=integer(view.byteOffset??0,0,declared)
    const size=integer(view.byteLength,1,declared)
    if(start+size>declared) fail('bufferView outside binary')
    const stride=view.byteStride===undefined?0:integer(view.byteStride,4,252)
    if(stride%4) fail('invalid stride')
    return {size,start,stride}
  })
  let totalElements=0
  const accessors=list(root.accessors,256).map(value=>{
    const a=object(value)
    const view=views[integer(a.bufferView,0,views.length-1)]
    const bytes=({5120:1,5121:1,5122:2,5123:2,5125:4,5126:4} as Record<number,number>)[integer(a.componentType,5120,5126)]
    const dimensions=typeof a.type==='string'?['SCALAR','VEC2','VEC3','VEC4'].indexOf(a.type)+1:0
    if (!bytes||!dimensions) fail('unsupported accessor format')
    const count=integer(a.count,1,MAX_ACCESSOR_ELEMENTS)
    totalElements+=count*dimensions
    if(totalElements>MAX_TOTAL_ELEMENTS) fail('geometry budget')
    const start=integer(a.byteOffset??0,0,view.size)
    const elementSize=bytes*dimensions
    const stride=view.stride||elementSize
    if(stride<elementSize||stride%bytes||(view.start+start)%bytes||start+(count-1)*stride+elementSize>view.size) fail('accessor outside bufferView')
    return {count,type:a.type,componentType:a.componentType}
  })
  let primitiveCount=0, triangles=0
  const meshes=list(root.meshes,64)
  if(!meshes.length) fail('no mesh')
  for(const mesh of meshes) {
    const primitives=list(object(mesh).primitives,MAX_PRIMITIVES)
    if(!primitives.length) fail('empty mesh')
    for(const value of primitives) {
      if(++primitiveCount>MAX_PRIMITIVES) fail('primitive budget')
      const p=object(value)
      if((p.mode??4)!==4) fail('only triangles supported')
      const attributes=object(p.attributes)
      const position=accessors[integer(attributes.POSITION,0,accessors.length-1)]
      if(position.type!=='VEC3'||position.componentType!==5126) fail('invalid position accessor')
      for(const [name,index] of Object.entries(attributes)){
        if(!['POSITION','NORMAL','COLOR_0','TEXCOORD_0','TANGENT'].includes(name)) fail('unsupported vertex attribute')
        if(accessors[integer(index,0,accessors.length-1)].count!==position.count) fail('attribute count mismatch')
      }
      let count=position.count
      if(p.indices!==undefined){
        const indices=accessors[integer(p.indices,0,accessors.length-1)]
        if(indices.type!=='SCALAR'||![5121,5123,5125].includes(Number(indices.componentType))) fail('invalid index accessor')
        count=indices.count
      }
      if(count%3) fail('incomplete triangle')
      triangles+=count/3
      if(triangles>200000) fail('triangle budget')
    }
  }
  // Deliberately no rendering/publication decision. Index values, instancing,
  // node graph, material semantics and decoded bounds require full validation.
  return {bytes:input.byteLength,primitiveCount,triangles,accessorElements:totalElements,profile:'static-untextured-preflight' as const}
}
