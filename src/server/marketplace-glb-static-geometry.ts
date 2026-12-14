import { preflightStaticProductGlb } from './marketplace-glb-preflight'

/**
 * Strict static geometry pilot, not a general-purpose glTF loader.
 * No texture, animation, remote resource, scene instancing or custom shader
 * support. This function does not authorize upload, persistence or rendering.
 */
type Obj = Record<string, unknown>
const reject = (reason: string): never => { throw new Error('GLB semantic validation: ' + reason) }
function obj(v: unknown): Obj {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return reject('expected object')
  return v as Obj
}
function arr(v: unknown): unknown[] {
  if (!Array.isArray(v)) return reject('expected array')
  return v
}
function exact(o: Obj, allowed: string[]) {
  for (const key of Object.keys(o)) if (!allowed.includes(key)) reject('unsupported property '+key)
  if (o.name !== undefined && (typeof o.name !== 'string' || o.name.length > 128)) reject('name')
}
function index(v: unknown, n: number): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v<0 || v>=n) return reject('reference out of range')
  return v
}
function tuple(v: unknown, n: number, min: number, max: number): number[] {
  if (!Array.isArray(v) || v.length!==n || v.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)) return reject('numeric vector')
  return v as number[]
}
function scalar(v: unknown, min: number, max: number): number {
  return tuple([v],1,min,max)[0]
}
type StaticPrimitive = {
  positions: number[]
  indices: number[]
  normals?: number[]
  colors?: number[]
  colorDimensions?: number
  baseColor: number[]
  doubleSided: boolean
}
type StaticNode = {mesh: number|null; children: number[]; translation: number[]; rotation: number[]}
export type StaticProductMeshPacket = { meshes: StaticPrimitive[][]; nodes: StaticNode[]; roots: number[] }

function inspectStaticGeometry(input: Uint8Array, prepare: boolean) {
  const preliminary=preflightStaticProductGlb(input)
  const data=new DataView(input.buffer,input.byteOffset,input.byteLength)
  const end=20+data.getUint32(12,true)
  const root=obj(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(input.subarray(20,end))))
  exact(root,['asset','buffers','bufferViews','accessors','meshes','materials','nodes','scenes','scene'])
  const asset=obj(root.asset)
  exact(asset,['version','generator','copyright','minVersion'])
  for(const k of ['generator','copyright']) if(asset[k]!==undefined&&(typeof asset[k]!=='string'||String(asset[k]).length>256)) reject('asset metadata')
  if(asset.minVersion!==undefined&&asset.minVersion!=='2.0') reject('asset minimum version')
  exact(obj(arr(root.buffers)[0]),['byteLength','name'])
  const views=arr(root.bufferViews).map(v=>{
    const o=obj(v)
    exact(o,['name','buffer','byteOffset','byteLength','byteStride','target'])
    if(o.target!==undefined&&o.target!==34962&&o.target!==34963) reject('buffer target')
    return {offset:Number(o.byteOffset??0),stride:Number(o.byteStride??0),target:o.target}
  })
  const accessors=arr(root.accessors).map(v=>{
    const a=obj(v)
    exact(a,['name','bufferView','byteOffset','componentType','count','type','min','max','normalized'])
    if(typeof a.type!=='string'||!['SCALAR','VEC2','VEC3','VEC4'].includes(a.type)) reject('accessor type')
    const dimensions=['SCALAR','VEC2','VEC3','VEC4'].indexOf(a.type as string)+1
    const width=a.componentType===5121?1:a.componentType===5123?2:a.componentType===5125||a.componentType===5126?4:reject('unsupported component type')
    if(a.normalized!==undefined&&a.normalized!==false) reject('normalized accessor unsupported')
    const view=views[index(a.bufferView,views.length)]
    const stride=view.stride||width*dimensions
    const start=end+8+view.offset+Number(a.byteOffset??0)
    const count=Number(a.count)
    const read=(i:number,d:number)=>{
      const pos=start+i*stride+d*width
      return a.componentType===5126?data.getFloat32(pos,true):width===1?data.getUint8(pos):width===2?data.getUint16(pos,true):data.getUint32(pos,true)
    }
    const lo=Array<number>(dimensions).fill(Infinity),hi=Array<number>(dimensions).fill(-Infinity)
    for(let i=0;i<count;i++) for(let d=0;d<dimensions;d++){
      const v=read(i,d)
      if(!Number.isFinite(v)||Math.abs(v)>1e7) reject('decoded element outside finite budget')
      lo[d]=Math.min(lo[d],v);hi[d]=Math.max(hi[d],v)
    }
    for(const [k,actual] of [['min',lo],['max',hi]] as const) {
      if(a[k]!==undefined){
        const declared=tuple(a[k],dimensions,-1e7,1e7)
        if(declared.some((v,d)=>Math.abs(v-actual[d])>Math.max(1e-7,Math.abs(actual[d])*1e-6))) reject('accessor bounds mismatch')
      }
    }
    return {count,dimensions,type:a.componentType,read,lo,hi,view}
  })
  const materials=arr(root.materials??[])
  if(materials.length>64) reject('material budget')
  for(const value of materials){
    const m=obj(value)
    exact(m,['name','pbrMetallicRoughness','doubleSided','alphaMode'])
    if(m.doubleSided!==undefined&&typeof m.doubleSided!=='boolean') reject('doubleSided')
    if(m.alphaMode!==undefined&&m.alphaMode!=='OPAQUE') reject('opaque material required')
    if(m.pbrMetallicRoughness!==undefined){
      const p=obj(m.pbrMetallicRoughness)
      exact(p,['baseColorFactor','metallicFactor','roughnessFactor'])
      if(p.baseColorFactor!==undefined) tuple(p.baseColorFactor,4,0,1)
      for(const k of ['metallicFactor','roughnessFactor']) if(p[k]!==undefined) scalar(p[k],0,1)
    }
  }
  const meshes=arr(root.meshes)
  let vertices=0
  const preparedMeshes: StaticPrimitive[][]=[]
  for(const value of meshes){
    const preparedPrimitives: StaticPrimitive[]=[]
    const mesh=obj(value);exact(mesh,['name','primitives'])
    for(const v of arr(mesh.primitives)){
      const p=obj(v);exact(p,['attributes','indices','material','mode'])
      const attributes=obj(p.attributes);exact(attributes,['POSITION','NORMAL','COLOR_0'])
      const position=accessors[index(attributes.POSITION,accessors.length)]
      if(position.dimensions!==3||position.type!==5126||position.view.target===34963) reject('position format')
      if(position.lo.some(v=>v< -10000)||position.hi.some(v=>v>10000)) reject('position bounds')
      vertices+=position.count
      if(vertices>200000) reject('vertex budget')
      if(attributes.NORMAL!==undefined){
        const n=accessors[index(attributes.NORMAL,accessors.length)]
        if(n.dimensions!==3||n.type!==5126||n.count!==position.count||n.view.target===34963) reject('normal format')
        for(let i=0;i<n.count;i++){
          const length=Math.hypot(n.read(i,0),n.read(i,1),n.read(i,2))
          if(Math.abs(length-1)>0.01) reject('normal length')
        }
      }
      if(attributes.COLOR_0!==undefined){
        const c=accessors[index(attributes.COLOR_0,accessors.length)]
        if(![3,4].includes(c.dimensions)||c.type!==5126||c.count!==position.count||c.view.target===34963||c.lo.some(v=>v<0)||c.hi.some(v=>v>1)) reject('vertex color format')
      }
      if(p.indices!==undefined){
        const i=accessors[index(p.indices,accessors.length)]
        if(i.dimensions!==1||![5121,5123,5125].includes(Number(i.type))||i.view.stride||i.view.target===34962||i.hi[0]>=position.count) reject('index outside vertex range')
      }
      const material=p.material!==undefined?obj(materials[index(p.material,materials.length)]):{}
      if(prepare){
        const flatten=(a:typeof position)=>Array.from({length:a.count*a.dimensions},(_,k)=>a.read(Math.floor(k/a.dimensions),k%a.dimensions))
        const idx=p.indices===undefined?Array.from({length:position.count},(_,i)=>i):flatten(accessors[index(p.indices,accessors.length)])
        const normal=attributes.NORMAL===undefined?undefined:accessors[index(attributes.NORMAL,accessors.length)]
        const color=attributes.COLOR_0===undefined?undefined:accessors[index(attributes.COLOR_0,accessors.length)]
        const pbr=material.pbrMetallicRoughness===undefined?{}:obj(material.pbrMetallicRoughness)
        preparedPrimitives.push({
          positions:flatten(position),indices:idx,
          ...(normal?{normals:flatten(normal)}:{}),
          ...(color?{colors:flatten(color),colorDimensions:color.dimensions}:{}),
          baseColor:pbr.baseColorFactor===undefined?[1,1,1,1]:tuple(pbr.baseColorFactor,4,0,1),
          doubleSided:material.doubleSided===true,
        })
      }
    }
    if(prepare) preparedMeshes.push(preparedPrimitives)
  }
  const nodes=arr(root.nodes)
  if(!nodes.length||nodes.length>128) reject('node budget')
  const meshUses=new Set<number>()
  const parents=Array<number>(nodes.length).fill(0)
  const graph=nodes.map(value=>{
    const n=obj(value)
    // Narrow pilot accepts translation and rotation only; scale/matrix and
    // mesh instancing require separate transformed-geometry acceptance.
    exact(n,['name','mesh','children','translation','rotation'])
    if(n.mesh!==undefined){
      const m=index(n.mesh,meshes.length)
      if(meshUses.has(m)) reject('mesh instancing unsupported')
      meshUses.add(m)
    }
    if(n.translation!==undefined) tuple(n.translation,3,-1000,1000)
    if(n.rotation!==undefined&&Math.abs(Math.hypot(...tuple(n.rotation,4,-1,1))-1)>0.0001) reject('rotation quaternion')
    return arr(n.children??[]).map(child=>{
      const id=index(child,nodes.length)
      if(++parents[id]>1) reject('multiple node parents')
      return id
    })
  })
  if(meshUses.size!==meshes.length) reject('unused mesh')
  const scenes=arr(root.scenes)
  if(scenes.length!==1||root.scene!==0) reject('one explicit default scene required')
  const scene=obj(scenes[0]);exact(scene,['name','nodes'])
  const seen=new Set<number>()
  const walk=(id:number,depth:number)=>{
    if(depth>12||seen.has(id)) reject('cyclic, duplicate or deep node graph')
    seen.add(id)
    for(const child of graph[id]) walk(child,depth+1)
  }
  for(const v of arr(scene.nodes)){
    const id=index(v,nodes.length)
    if(parents[id]!==0) reject('scene root has a parent')
    walk(id,1)
  }
  if(seen.size!==nodes.length) reject('unreachable node graph')
  const summary={...preliminary,vertices,nodes:nodes.length,semanticProfile:'static-geometry-v1' as const}
  const packet:StaticProductMeshPacket|null=prepare?{
    meshes:preparedMeshes,
    nodes:nodes.map((value,i)=>{
      const n=obj(value)
      return {mesh:n.mesh===undefined?null:index(n.mesh,meshes.length),children:graph[i],
        translation:n.translation===undefined?[0,0,0]:tuple(n.translation,3,-1000,1000),
        rotation:n.rotation===undefined?[0,0,0,1]:tuple(n.rotation,4,-1,1)}
    }),
    roots:arr(scene.nodes).map(v=>index(v,nodes.length)),
  }:null
  return {summary,packet}
}
export function validateStaticProductGeometry(input:Uint8Array) {
  return inspectStaticGeometry(input,false).summary
}
/** Extracts only typed, validated numeric fields. A client need not parse arbitrary
 * GLB metadata or resolve resources. This is not a publication or rendering gate. */
export function prepareStaticProductMesh(input:Uint8Array):StaticProductMeshPacket {
  const {packet}=inspectStaticGeometry(input,true)
  if(!packet) return reject('mesh preparation failed')
  return packet
}
