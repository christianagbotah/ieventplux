/** Client-side bounded numeric mesh packet decoder. Never fetches resources. */
type Vec3=[number,number,number]
type Quat=[number,number,number,number]
type RecordValue=Record<string,unknown>
export const MAX_VIEWER_TRIANGLES=50000
const bad=():never=>{throw Error('Unsupported or invalid 3D preview')}
function record(v:unknown):RecordValue {
 if(!v||typeof v!=='object'||Array.isArray(v))return bad()
 return v as RecordValue
}
function list(v:unknown,max:number):unknown[]{
 if(!Array.isArray(v)||v.length>max)return bad()
 return v
}
function num(v:unknown,min:number,max:number):number{
 if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)return bad()
 return v
}
function idx(v:unknown,n:number):number{
 const i=num(v,0,n-1);if(!Number.isInteger(i))return bad();return i
}
function vec(v:unknown,n:number,min:number,max:number):number[]{
 const a=list(v,n);if(a.length!==n)return bad()
 return a.map(x=>num(x,min,max))
}
function add(a:Vec3,b:Vec3):Vec3{return [a[0]+b[0],a[1]+b[1],a[2]+b[2]]}
function sub(a:Vec3,b:Vec3):Vec3{return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function cross(a:Vec3,b:Vec3):Vec3{return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function rotate(q:Quat,v:Vec3):Vec3{
 const u:Vec3=[q[0],q[1],q[2]],t=cross(u,v),s=cross(u,t)
 return add(v,[2*(q[3]*t[0]+s[0]),2*(q[3]*t[1]+s[1]),2*(q[3]*t[2]+s[2])])
}
function multiply(a:Quat,b:Quat):Quat{
 return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
  a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]]
}
type Primitive={positions:number[];indices:number[];colors?:number[];colorDimensions:number;baseColor:number[];doubleSided:boolean;uv?:number[];texture?:number}
type Node={mesh:number|null;children:number[];translation:Vec3;rotation:Quat}
export type ViewerMesh={vertices:Float32Array;triangleCount:number;groups:{first:number;count:number;doubleSided:boolean;texture?:number}[];uv?:Float32Array;textures?:{width:number;height:number;rgb:Uint8Array}[]}
/** Output is interleaved normalized position, RGB, face normal. The lower
 * preview budget is intentional; larger verified products retain photo fallback. */
export function decodeStaticViewerMesh(raw:unknown):ViewerMesh{
 const root=record(raw),meshRows=list(root.meshes,64),nodeRows=list(root.nodes,128)
 if(!meshRows.length||!nodeRows.length)return bad()
 const textures=list(root.textures??[],2).map(value=>{const t=record(value),width=idx(t.width,129),height=idx(t.height,129);if(!width||!height)return bad();const rgb=list(t.rgb,width*height*3);if(rgb.length!==width*height*3)return bad();return {width,height,rgb:Uint8Array.from(rgb.map(v=>idx(v,256)))}})
 let triangles=0,sourceVertices=0,primitiveCount=0
 const meshes:Primitive[][]=meshRows.map(row=>{
  const primitives=list(row,128)
  if(!primitives.length)return bad()
  return primitives.map(value=>{
   if(++primitiveCount>128)return bad()
   const p=record(value),pos=list(p.positions,600000)
   if(!pos.length||pos.length%3)return bad()
   const count=pos.length/3
   sourceVertices+=count;if(sourceVertices>200000)return bad()
   const positions=pos.map(v=>num(v,-10000,10000))
   const indexRows=list(p.indices,MAX_VIEWER_TRIANGLES*3)
   if(!indexRows.length||indexRows.length%3)return bad()
   triangles+=indexRows.length/3;if(triangles>MAX_VIEWER_TRIANGLES)return bad()
   const indices=indexRows.map(v=>idx(v,count))
   const baseColor=vec(p.baseColor,4,0,1)
   const colorDimensions=p.colorDimensions===undefined?0:num(p.colorDimensions,3,4)
   if(typeof p.doubleSided!=='boolean'||![0,3,4].includes(colorDimensions))return bad()
   let colors:number[]|undefined
   if(p.colors!==undefined){
    if(!colorDimensions)return bad()
    colors=vec(p.colors,count*colorDimensions,0,1)
   }else if(colorDimensions)return bad()
   const texture=p.texture===undefined?undefined:idx(p.texture,textures.length)
   const uv=texture===undefined?undefined:vec(p.uv,count*2,0,1)
   if(texture===undefined&&p.uv!==undefined)return bad()
   return {positions,indices,colors,colorDimensions,baseColor,doubleSided:p.doubleSided,texture,uv}
  })
 })
 const parents=Array<number>(nodeRows.length).fill(0),meshUses=new Set<number>()
 const nodes:Node[]=nodeRows.map(value=>{
  const n=record(value),mesh=n.mesh===null?null:idx(n.mesh,meshes.length)
  if(mesh!==null){if(meshUses.has(mesh))return bad();meshUses.add(mesh)}
  const children=list(n.children,nodeRows.length).map(v=>{const i=idx(v,nodeRows.length);if(++parents[i]>1)return bad();return i})
  const translation=vec(n.translation,3,-1000,1000) as Vec3
  const rotation=vec(n.rotation,4,-1,1) as Quat
  const length=Math.hypot(...rotation)
  if(Math.abs(length-1)>0.0001)return bad()
  return {mesh,children,translation,rotation:rotation.map(v=>v/length) as Quat}
 })
 if(meshUses.size!==meshes.length)return bad()
 const out=new Float32Array(triangles*27),seen=new Set<number>()
 const uvOut=textures.length?new Float32Array(triangles*6):undefined
 const groups:ViewerMesh['groups']=[]
 const lo:Vec3=[Infinity,Infinity,Infinity],hi:Vec3=[-Infinity,-Infinity,-Infinity]
 let offset=0,nondegenerate=0
 const walk=(id:number,parentQ:Quat,parentT:Vec3,depth:number)=>{
  if(depth>12||seen.has(id))return bad()
  seen.add(id);const n=nodes[id],q=multiply(parentQ,n.rotation),t=add(parentT,rotate(parentQ,n.translation))
  if(n.mesh!==null)for(const p of meshes[n.mesh]){
   const first=offset/9
   const vertex=(i:number)=>add(rotate(q,[p.positions[3*i],p.positions[3*i+1],p.positions[3*i+2]]),t)
   for(let j=0;j<p.indices.length;j+=3){
    const points=p.indices.slice(j,j+3).map(vertex)
    const face=cross(sub(points[1],points[0]),sub(points[2],points[0]))
    const length=Math.hypot(...face)
    if(length>1e-12)nondegenerate++
    const normal:Vec3=length>1e-12?face.map(v=>v/length) as Vec3:[0,0,1]
    for(let k=0;k<3;k++){
     const point=points[k],index=p.indices[j+k]
     for(let d=0;d<3;d++){lo[d]=Math.min(lo[d],point[d]);hi[d]=Math.max(hi[d],point[d])}
     const color=p.baseColor.slice(0,3).map((v,d)=>v*(p.colors?p.colors[index*p.colorDimensions+d]:1))
     if(uvOut&&p.uv)uvOut.set([p.uv[index*2],p.uv[index*2+1]],offset/9*2)
     out.set([...point,...color,...normal],offset);offset+=9
    }
   }
   groups.push({first,count:offset/9-first,doubleSided:p.doubleSided,...(p.texture===undefined?{}:{texture:p.texture})})
  }
  for(const child of n.children)walk(child,q,t,depth+1)
 }
 for(const value of list(root.roots,nodes.length)){
  const i=idx(value,nodes.length);if(parents[i])return bad();walk(i,[0,0,0,1],[0,0,0],1)
 }
 if(seen.size!==nodes.length||offset!==out.length||!nondegenerate)return bad()
 const center:Vec3=lo.map((v,i)=>(v+hi[i])/2) as Vec3
 let radius=0
 for(let i=0;i<out.length;i+=9){
  for(let d=0;d<3;d++)out[i+d]-=center[d]
  radius=Math.max(radius,Math.hypot(out[i],out[i+1],out[i+2]))
 }
 if(!Number.isFinite(radius)||radius<1e-8)return bad()
 for(let i=0;i<out.length;i+=9)for(let d=0;d<3;d++)out[i+d]/=radius
 return {vertices:out,triangleCount:triangles,groups,...(uvOut?{uv:uvOut,textures}:{})}
}
export type ViewerCamera={yaw:number;pitch:number;zoom:number}
export const initialViewerCamera:ViewerCamera={yaw:30,pitch:20,zoom:1}
export function changeViewerCamera(camera:ViewerCamera,delta:Partial<ViewerCamera>):ViewerCamera{
 const finite=(v:number|undefined)=>typeof v==='number'&&Number.isFinite(v)?v:0
 return {yaw:((camera.yaw+finite(delta.yaw))%360+360)%360,
  pitch:Math.max(-85,Math.min(85,camera.pitch+finite(delta.pitch))),
  zoom:Math.max(.6,Math.min(2.5,camera.zoom+finite(delta.zoom)))}
}
