/** Deliberately small, dependency-free mesh preview for native SVG. Actual
 * model geometry is projected using an orthographic orbit camera, not photos.
 * Painter sorting is approximate; high complexity models retain photo fallback. */
type V=[number,number,number]
type Q=[number,number,number,number]
type O=Record<string,unknown>
type Face={points:[V,V,V];color:V;doubleSided:boolean}
export const NATIVE_TRIANGLE_LIMIT=800
export const NATIVE_VERTEX_LIMIT=12000
export const NATIVE_TEXTURED_TRIANGLE_LIMIT=128
export const NATIVE_RENDER_FACE_LIMIT=2048
const reject=():never=>{throw Error('Model exceeds native preview capabilities')}
const obj=(x:unknown):O=>x&&typeof x==='object'&&!Array.isArray(x)?x as O:reject()
const arr=(x:unknown,max:number):unknown[]=>Array.isArray(x)&&x.length<=max?x:reject()
const num=(x:unknown,min:number,max:number):number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:reject()
function idx(x:unknown,n:number):number{const v=num(x,0,n-1);return Number.isInteger(v)?v:reject()}
function tuple(x:unknown,n:number,min:number,max:number):number[]{const a=arr(x,n);if(a.length!==n)return reject();return a.map(v=>num(v,min,max))}
function add(a:V,b:V):V{return [a[0]+b[0],a[1]+b[1],a[2]+b[2]]}
function sub(a:V,b:V):V{return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function cross(a:V,b:V):V{return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function rotate(q:Q,v:V):V{const u:V=[q[0],q[1],q[2]],t=cross(u,v),s=cross(u,t);return add(v,[2*(q[3]*t[0]+s[0]),2*(q[3]*t[1]+s[1]),2*(q[3]*t[2]+s[2])])}
function mul(a:Q,b:Q):Q{return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]]}
export function decodeNativeModel(raw:unknown):Face[]{
 const root=obj(raw)
 const textures=arr(root.textures??[],2).map(value=>{const t=obj(value),width=idx(t.width,129),height=idx(t.height,129);if(!width||!height)return reject();const rgb=arr(t.rgb,width*height*3);if(rgb.length!==width*height*3)return reject();return {width,height,rgb:Uint8Array.from(rgb.map(v=>idx(v,256)))}})
 let expanded=0,textured=0
 const meshesRaw=arr(root.meshes,64),nodesRaw=arr(root.nodes,128)
 if(!meshesRaw.length||!nodesRaw.length)return reject()
 let triangles=0,vertices=0,primitives=0
 const meshes=meshesRaw.map(mesh=>{
  const parts=arr(mesh,128);if(!parts.length)return reject()
  return parts.map(part=>{
   if(++primitives>128)return reject()
   const p=obj(part)
   const texture=p.texture===undefined?null:textures[idx(p.texture,textures.length)]!
   if(!texture&&p.uv!==undefined)return reject()
   const positions=arr(p.positions,NATIVE_VERTEX_LIMIT*3)
   if(!positions.length||positions.length%3)return reject()
   const count=positions.length/3
   vertices+=count;if(vertices>NATIVE_VERTEX_LIMIT)return reject()
   const pts:V[]=[]
   for(let i=0;i<positions.length;i+=3)pts.push([num(positions[i],-10000,10000),num(positions[i+1],-10000,10000),num(positions[i+2],-10000,10000)])
   const indices=arr(p.indices,NATIVE_TRIANGLE_LIMIT*3).map(v=>idx(v,count))
   if(!indices.length||indices.length%3)return reject()
   triangles+=indices.length/3;if(triangles>NATIVE_TRIANGLE_LIMIT)return reject()
   const rgba=tuple(p.baseColor,4,0,1)
   if(typeof p.doubleSided!=='boolean')return reject()
   const dims=p.colorDimensions===undefined?0:num(p.colorDimensions,3,4)
   if(![0,3,4].includes(dims))return reject()
   const colors=p.colors===undefined?null:tuple(p.colors,count*dims,0,1)
   if(!!colors!==!!dims)return reject()
   const uv=texture?tuple(p.uv,count*2,0,1):null
   if(texture){textured+=indices.length/3;if(textured>NATIVE_TEXTURED_TRIANGLE_LIMIT)return reject()}
   const base:V=[rgba[0]!,rgba[1]!,rgba[2]!]
   const color=(i:number):V=>colors?[base[0]*colors[i*dims]!,base[1]*colors[i*dims+1]!,base[2]*colors[i*dims+2]!]:base
   const faces:Face[]=[]
   for(let i=0;i<indices.length;i+=3){
    const a=indices[i]!,b=indices[i+1]!,c=indices[i+2]!,ca=color(a),cb=color(b),cc=color(c)
    const doubleSided=p.doubleSided
    if(!texture||!uv){
     if(++expanded>NATIVE_RENDER_FACE_LIMIT)return reject()
     faces.push({points:[pts[a]!,pts[b]!,pts[c]!],color:[(ca[0]+cb[0]+cc[0])/3,(ca[1]+cb[1]+cc[1])/3,(ca[2]+cb[2]+cc[2])/3],doubleSided});continue
    }
    // Bounded barycentric surface sampling: split into 4x4 microtriangles.
    // This is an approximate native preview, not full-resolution GPU mapping.
    const interpolate=(u:number,v:number):V=>{
     const pa=pts[a]!,pb=pts[b]!,pc=pts[c]!
     return [pa[0]*(1-u-v)+pb[0]*u+pc[0]*v,pa[1]*(1-u-v)+pb[1]*u+pc[1]*v,pa[2]*(1-u-v)+pb[2]*u+pc[2]*v]
    }
    const sample=(u:number,v:number):V=>{
     const x=(uv[a*2]!*(1-u-v)+uv[b*2]!*u+uv[c*2]!*v)*texture.width-.5
     const y=(uv[a*2+1]!*(1-u-v)+uv[b*2+1]!*u+uv[c*2+1]!*v)*texture.height-.5
     const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0
     const at=(px:number,py:number,d:number)=>texture.rgb[(Math.max(0,Math.min(texture.height-1,py))*texture.width+Math.max(0,Math.min(texture.width-1,px)))*3+d]!/255
     return [0,1,2].map(d=>{
      const colour=ca[d]!*(1-u-v)+cb[d]!*u+cc[d]!*v
      return colour*((at(x0,y0,d)*(1-fx)+at(x0+1,y0,d)*fx)*(1-fy)+(at(x0,y0+1,d)*(1-fx)+at(x0+1,y0+1,d)*fx)*fy)
     }) as V
    }
    const emit=(p0:[number,number],p1:[number,number],p2:[number,number])=>{
     if(++expanded>NATIVE_RENDER_FACE_LIMIT)return reject()
     const u=(p0[0]+p1[0]+p2[0])/3,v=(p0[1]+p1[1]+p2[1])/3
     faces.push({points:[interpolate(...p0),interpolate(...p1),interpolate(...p2)],color:sample(u,v),doubleSided})
    }
    const n=4
    for(let u=0;u<n;u++)for(let v=0;v<n-u;v++){
     emit([u/n,v/n],[(u+1)/n,v/n],[u/n,(v+1)/n])
     if(u+v<n-1)emit([(u+1)/n,v/n],[(u+1)/n,(v+1)/n],[u/n,(v+1)/n])
    }
   }
   return faces
  }).flat()
 })
 const parents=Array<number>(nodesRaw.length).fill(0),uses=new Set<number>()
 const nodes=nodesRaw.map(value=>{
  const n=obj(value),mesh=n.mesh===null?null:idx(n.mesh,meshes.length)
  if(mesh!==null){if(uses.has(mesh))return reject();uses.add(mesh)}
  const children=arr(n.children,nodesRaw.length).map(v=>{const i=idx(v,nodesRaw.length);parents[i]=(parents[i]??0)+1;if(parents[i]!>1)return reject();return i})
  const translation=tuple(n.translation,3,-1000,1000) as V,rotation=tuple(n.rotation,4,-1,1) as Q
  const length=Math.hypot(...rotation);if(Math.abs(length-1)>.0001)return reject()
  return {mesh,children,translation,rotation:rotation.map(x=>x/length) as Q}
 })
 if(uses.size!==meshes.length)return reject()
 const faces:Face[]=[],seen=new Set<number>(),lo:V=[Infinity,Infinity,Infinity],hi:V=[-Infinity,-Infinity,-Infinity]
 let solid=0
 const walk=(id:number,parent:Q,offset:V,depth:number)=>{
  if(depth>12||seen.has(id))return reject();seen.add(id)
  const n=nodes[id]!,q=mul(parent,n.rotation),t=add(offset,rotate(parent,n.translation))
  if(n.mesh!==null)for(const face of meshes[n.mesh]!){
   const pts=face.points.map(v=>add(rotate(q,v),t)) as [V,V,V]
   if(Math.hypot(...cross(sub(pts[1],pts[0]),sub(pts[2],pts[0])))>1e-12)solid++
   for(const v of pts)for(let d=0;d<3;d++){lo[d]=Math.min(lo[d]!,v[d]!);hi[d]=Math.max(hi[d]!,v[d]!)}
   faces.push({...face,points:pts})
  }
  for(const child of n.children)walk(child,q,t,depth+1)
 }
 for(const v of arr(root.roots,nodes.length)){const id=idx(v,nodes.length);if(parents[id])return reject();walk(id,[0,0,0,1],[0,0,0],1)}
 if(seen.size!==nodes.length||faces.length!==expanded||!solid)return reject()
 const center:V=[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,(lo[2]+hi[2])/2]
 let radius=0
 for(const face of faces){face.points=face.points.map(v=>{const p=sub(v,center);radius=Math.max(radius,Math.hypot(...p));return p}) as [V,V,V]}
 if(!Number.isFinite(radius)||radius<1e-8)return reject()
 for(const face of faces)face.points=face.points.map(v=>v.map(x=>x/radius) as V) as [V,V,V]
 return faces
}
export type NativeCamera={yaw:number;pitch:number;zoom:number}
export const defaultNativeCamera:NativeCamera={yaw:30,pitch:20,zoom:1}
export function adjustNativeCamera(c:NativeCamera,delta:Partial<NativeCamera>):NativeCamera{
 const finite=(n:number|undefined)=>typeof n==='number'&&Number.isFinite(n)?n:0
 return {yaw:((c.yaw+finite(delta.yaw))%360+360)%360,pitch:Math.max(-85,Math.min(85,c.pitch+finite(delta.pitch))),zoom:Math.max(.6,Math.min(2.5,c.zoom+finite(delta.zoom)))}
}
export function projectNativeModel(faces:Face[],camera:NativeCamera){
 const y=camera.yaw*Math.PI/180,x=camera.pitch*Math.PI/180,cy=Math.cos(y),sy=Math.sin(y),cx=Math.cos(x),sx=Math.sin(x)
 const orbit=(v:V):V=>{const z=-sy*v[0]+cy*v[2];return [cy*v[0]+sy*v[2],cx*v[1]-sx*z,sx*v[1]+cx*z]}
 return faces.flatMap((face,id)=>{
  const [a,b,c]=face.points.map(orbit) as [V,V,V]
  const normal=cross(sub(b,a),sub(c,a)),length=Math.hypot(...normal)
  if(length<1e-12||(!face.doubleSided&&normal[2]<=0))return []
  const sign=normal[2]<0?-1:1
  const light=.38+.62*Math.max(0,sign*(.4*normal[0]+.6*normal[1]+normal[2])/(length*Math.hypot(.4,.6,1)))
  const color='rgb('+face.color.map(v=>Math.round(v*light*255)).join(',')+')'
  const points=[a,b,c].map(v=>[150+v[0]*125*camera.zoom,150-v[1]*125*camera.zoom].map(n=>n.toFixed(2)).join(',')).join(' ')
  return [{id,points,color,depth:(a[2]+b[2]+c[2])/3}]
 }).sort((a,b)=>a.depth-b.depth)
}
