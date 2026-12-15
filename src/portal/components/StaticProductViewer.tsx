'use client'

import {useEffect,useRef,useState} from 'react'
import {changeViewerCamera,decodeStaticViewerMesh,initialViewerCamera,type ViewerCamera} from '../lib/static-product-viewer'

const vertexSource=`
attribute vec3 aPosition;
attribute vec3 aColor;
attribute vec3 aNormal;
attribute vec2 aUV;
uniform vec2 uAngles;
uniform vec2 uFit;
uniform float uZoom;
varying vec3 vColor;
varying vec3 vNormal;
varying vec2 vUV;
vec3 orbit(vec3 p) {
 float cy=cos(uAngles.x),sy=sin(uAngles.x);
 float cx=cos(uAngles.y),sx=sin(uAngles.y);
 vec3 y=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
 return vec3(y.x,cx*y.y-sx*y.z,sx*y.y+cx*y.z);
}
void main(){
 vec3 p=orbit(aPosition);
 gl_Position=vec4(p.xy*uFit*uZoom*.85,-p.z*.4,1.);
 vColor=aColor;vNormal=orbit(aNormal);vUV=aUV;
}`
const fragmentSource=`
precision mediump float;
uniform sampler2D uTexture;
varying vec3 vColor;
varying vec3 vNormal;
varying vec2 vUV;
void main(){
 vec3 n=normalize(vNormal);
 if(!gl_FrontFacing)n=-n;
 float light=.38+.62*max(dot(n,normalize(vec3(.4,.6,1.))),0.);
 gl_FragColor=vec4(vColor*texture2D(uTexture,vUV).rgb*light,1.);
}`
function renderer(canvas:HTMLCanvasElement,packet:unknown){
 const mesh=decodeStaticViewerMesh(packet)
 const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:false})
 if(!gl)throw Error('WebGL unavailable')
 const shaders:WebGLShader[]=[]
 let program:WebGLProgram|null=null,buffer:WebGLBuffer|null=null,uvBuffer:WebGLBuffer|null=null
 const textures:WebGLTexture[]=[]
 const dispose=()=>{
  if(buffer)gl.deleteBuffer(buffer)
  if(uvBuffer)gl.deleteBuffer(uvBuffer)
  textures.forEach(texture=>gl.deleteTexture(texture))
  if(program)gl.deleteProgram(program)
  shaders.forEach(shader=>gl.deleteShader(shader))
 }
 try{
  const compile=(kind:number,source:string)=>{
   const shader=gl.createShader(kind);if(!shader)throw Error('Shader unavailable')
   shaders.push(shader);gl.shaderSource(shader,source);gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Shader unavailable')
   return shader
  }
  program=gl.createProgram();if(!program)throw Error('Preview unavailable')
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertexSource))
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragmentSource))
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Preview unavailable')
  gl.useProgram(program)
  buffer=gl.createBuffer();if(!buffer)throw Error('Geometry buffer unavailable')
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW)
  for(const [name,offset] of [['aPosition',0],['aColor',12],['aNormal',24]] as const){
   const location=gl.getAttribLocation(program,name)
   if(location<0)throw Error('Geometry attribute unavailable')
   gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,3,gl.FLOAT,false,36,offset)
  }
  const uvLocation=gl.getAttribLocation(program,'aUV')
  if(uvLocation<0)throw Error('UV attribute unavailable')
  if(mesh.uv){
   uvBuffer=gl.createBuffer();if(!uvBuffer)throw Error('UV buffer unavailable')
   gl.bindBuffer(gl.ARRAY_BUFFER,uvBuffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.uv,gl.STATIC_DRAW)
   gl.enableVertexAttribArray(uvLocation);gl.vertexAttribPointer(uvLocation,2,gl.FLOAT,false,0,0)
  }else{gl.disableVertexAttribArray(uvLocation);gl.vertexAttrib2f(uvLocation,0,0)}
  gl.activeTexture(gl.TEXTURE0);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  for(const source of [{width:1,height:1,rgb:Uint8Array.from([255,255,255])},...(mesh.textures??[])]){
   const texture=gl.createTexture();if(!texture)throw Error('Texture unavailable')
   textures.push(texture);gl.bindTexture(gl.TEXTURE_2D,texture)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,source.width,source.height,0,gl.RGB,gl.UNSIGNED_BYTE,source.rgb)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  }
  const sampler=gl.getUniformLocation(program,'uTexture')
  if(!sampler||gl.getError()!==gl.NO_ERROR)throw Error('Texture upload unavailable')
  gl.uniform1i(sampler,0)
  const angles=gl.getUniformLocation(program,'uAngles'),fit=gl.getUniformLocation(program,'uFit'),zoom=gl.getUniformLocation(program,'uZoom')
  if(!angles||!fit||!zoom)throw Error('Camera unavailable')
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
  gl.cullFace(gl.BACK);gl.frontFace(gl.CCW)
  gl.clearColor(0,0,0,0)
  const draw=(camera:ViewerCamera)=>{
   if(gl.isContextLost())throw Error('Preview context lost')
   const w=canvas.clientWidth,h=canvas.clientHeight
   if(!w||!h)return false
   const ratio=Math.min(window.devicePixelRatio||1,2,1200/Math.max(w,h))
   const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio))
   if(canvas.width!==width)canvas.width=width
   if(canvas.height!==height)canvas.height=height
   gl.viewport(0,0,width,height)
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   gl.uniform2f(angles,camera.yaw*Math.PI/180,camera.pitch*Math.PI/180)
   gl.uniform2f(fit,Math.min(1,height/width),Math.min(1,width/height))
   gl.uniform1f(zoom,camera.zoom)
   for(const group of mesh.groups){
    if(group.doubleSided)gl.disable(gl.CULL_FACE);else gl.enable(gl.CULL_FACE)
    gl.bindTexture(gl.TEXTURE_2D,textures[group.texture===undefined?0:group.texture+1]);gl.drawArrays(gl.TRIANGLES,group.first,group.count)
   }
   if(gl.getError()!==gl.NO_ERROR)throw Error('Preview rendering failed')
   return true
  }
  return {draw,dispose}
 }catch(e){dispose();throw e}
}

function ActivePreview({packet,name,onClose,onAvailabilityChange}:{packet:unknown;name:string;onClose:()=>void;onAvailabilityChange?:(ready:boolean)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null)
 const live=useRef(initialViewerCamera)
 const draw=useRef<((camera:ViewerCamera)=>void)|null>(null)
 const pointer=useRef<{id:number;x:number;y:number}|null>(null)
 const [camera,setCamera]=useState(initialViewerCamera)
 const [failed,setFailed]=useState(false)
 const change=(delta:Partial<ViewerCamera>)=>{
  const next=changeViewerCamera(live.current,delta)
  live.current=next;setCamera(next);draw.current?.(next)
 }
 const reset=()=>{live.current=initialViewerCamera;setCamera(initialViewerCamera);draw.current?.(initialViewerCamera)}
 useEffect(()=>{
  const element=canvas.current
  if(!element)return
  let instance:ReturnType<typeof renderer>|undefined,observer:ResizeObserver|undefined
  let ready=false
  const fail=()=>{draw.current=null;setFailed(true);if(ready){ready=false;onAvailabilityChange?.(false)}}
  const lost=(event:Event)=>{event.preventDefault();fail()}
  const renderFrame=(camera:ViewerCamera)=>{
   try{if(instance?.draw(camera)&&!ready){ready=true;onAvailabilityChange?.(true)}}catch{fail()}
  }
  const resized=()=>draw.current?.(live.current)
  try{
   instance=renderer(element,packet);draw.current=renderFrame
   element.addEventListener('webglcontextlost',lost)
   if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(resized);observer.observe(element)}
   window.addEventListener('resize',resized)
   resized()
  }catch{fail()}
  return ()=>{
   if(ready)onAvailabilityChange?.(false)
   pointer.current=null;draw.current=null;observer?.disconnect()
   window.removeEventListener('resize',resized);element.removeEventListener('webglcontextlost',lost);instance?.dispose()
  }
 },[packet,onAvailabilityChange])
 const button='min-h-11 rounded-lg border bg-background px-3 py-2 text-sm font-medium text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
 return <section aria-label={name+' 3D preview'} className="space-y-3 rounded-xl border bg-card p-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Interactive 3D preview</h3><button type="button" className={button} onClick={onClose}>Back to photos</button></div>
  {failed?<p role="status" className="rounded-lg bg-muted p-4 text-sm">3D preview unavailable on this device or for this model. You can still use the product photo gallery.</p>:<>
   <canvas ref={canvas} role="img" aria-label={name+' rotatable 3D geometry'} className="aspect-square max-h-[420px] w-full touch-none rounded-xl bg-muted"
    onPointerDown={e=>{if(pointer.current)return;pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerMove={e=>{const p=pointer.current;if(!p||p.id!==e.pointerId)return;change({yaw:(e.clientX-p.x)*.6,pitch:(e.clientY-p.y)*.6});pointer.current={id:p.id,x:e.clientX,y:e.clientY}}}
    onPointerUp={e=>{if(pointer.current?.id===e.pointerId)pointer.current=null}}
    onPointerCancel={()=>{pointer.current=null}} onLostPointerCapture={()=>{pointer.current=null}}/>
   <div className="flex flex-wrap justify-center gap-2" aria-label="3D view controls">
    <button type="button" className={button} onClick={()=>change({yaw:-15})} aria-label="Rotate left">←</button>
    <button type="button" className={button} onClick={()=>change({yaw:15})} aria-label="Rotate right">→</button>
    <button type="button" className={button} onClick={()=>change({pitch:-15})} aria-label="Tilt up">↑</button>
    <button type="button" className={button} onClick={()=>change({pitch:15})} aria-label="Tilt down">↓</button>
    <button type="button" className={button} onClick={()=>change({zoom:-.2})} disabled={camera.zoom<=.6} aria-label="Zoom out">−</button>
    <button type="button" className={button} onClick={()=>change({zoom:.2})} disabled={camera.zoom>=2.5} aria-label="Zoom in">+</button>
    <button type="button" className={button} onClick={reset}>Reset view</button>
   </div>
   <p className="text-center text-xs text-muted-foreground">Drag to rotate, or use the controls. Static geometry preview with simplified lighting; consult the seller photos for finish and appearance.</p>
  </>}
 </section>
}
/** Prototype accepts a validated numeric packet from its eventual authorized
 * product source. No URLs, network access, publication or raw GLB parsing. */
export function StaticProductViewer({packet,name,initialOpen=false,onClose,onAvailabilityChange}:{packet:unknown;name:string;initialOpen?:boolean;onClose?:()=>void;onAvailabilityChange?:(ready:boolean)=>void}){
 const [open,setOpen]=useState(initialOpen)
 if(packet===null||packet===undefined)return null
 return open?<ActivePreview packet={packet} name={name} onAvailabilityChange={onAvailabilityChange} onClose={()=>{setOpen(false);onClose?.()}}/>:<button type="button" onClick={()=>setOpen(true)} className="min-h-11 rounded-lg border bg-background px-4 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">View 3D model</button>
}
