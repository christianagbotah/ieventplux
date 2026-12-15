import {expect,test} from 'bun:test'
import {adjustNativeCamera,decodeNativeModel,defaultNativeCamera,NATIVE_TRIANGLE_LIMIT,projectNativeModel} from './native-product-model'
function fixture(){
 return {meshes:[[{positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2],baseColor:[.2,.4,.6,1],doubleSided:true}]],nodes:[{mesh:0,children:[] as number[],translation:[0,0,0],rotation:[0,0,0,1]}],roots:[0]}
}
test('native model renders actual triangle geometry, preserves colour and changes camera projection',()=>{
 const data=fixture(),faces=decodeNativeModel(data)
 expect(faces.length).toBe(1)
 const initial=projectNativeModel(faces,defaultNativeCamera)
 expect(initial.length).toBe(1)
 expect(initial[0]!.color).toMatch(/^rgb\(/)
 const rotated=projectNativeModel(faces,adjustNativeCamera(defaultNativeCamera,{yaw:30,zoom:.2}))
 expect(rotated[0]!.points).not.toEqual(initial[0]!.points)
 data.nodes[0]!.translation=[10,20,30]
 expect(projectNativeModel(decodeNativeModel(data),defaultNativeCamera)).toEqual(initial)
})
test('native renderer refuses malformed geometry, cyclic nodes and excessive triangle count',()=>{
 for(const change of [
  (p:ReturnType<typeof fixture>)=>{p.meshes[0]![0]!.indices=[0,1,3]},
  (p:ReturnType<typeof fixture>)=>{p.meshes[0]![0]!.positions[0]=Infinity},
  (p:ReturnType<typeof fixture>)=>{p.meshes[0]![0]!.positions.fill(0)},
  (p:ReturnType<typeof fixture>)=>{p.nodes[0]!.children=[0]},
  (p:ReturnType<typeof fixture>)=>{p.roots=[0,0]},
  (p:ReturnType<typeof fixture>)=>{p.meshes[0]![0]!.indices=Array((NATIVE_TRIANGLE_LIMIT+1)*3).fill(0)},
 ]){
  const data=fixture();change(data)
  expect(()=>decodeNativeModel(data)).toThrow('native preview capabilities')
 }
})
test('native camera wraps rotation and clamps pitch and zoom',()=>{
 expect(adjustNativeCamera(defaultNativeCamera,{yaw:-60,pitch:1000,zoom:1000})).toEqual({yaw:330,pitch:85,zoom:2.5})
 expect(adjustNativeCamera(defaultNativeCamera,{yaw:NaN,pitch:-1000,zoom:-1000})).toEqual({yaw:30,pitch:-85,zoom:.6})
})

test('native preview samples genuine texture colours and bounds subdivision',()=>{
 const data=fixture()
 const primitive={...data.meshes[0]![0]!,baseColor:[1,1,1,1],texture:0,uv:[0,0,1,0,0,1]}
 const packet={...data,meshes:[[primitive]],textures:[{width:2,height:1,rgb:[255,0,0,0,0,255]}]}
 const faces=decodeNativeModel(packet)
 expect(faces.length).toBe(16)
 expect(faces.some(f=>f.color[0]>.9&&f.color[2]<.1)).toBe(true)
 expect(faces.some(f=>f.color[2]>.9&&f.color[0]<.1)).toBe(true)
 expect(projectNativeModel(faces,defaultNativeCamera).length).toBe(16)
 expect(()=>decodeNativeModel({...packet,textures:[{width:2,height:1,rgb:[255]}]})).toThrow('native preview capabilities')
 expect(()=>decodeNativeModel({...packet,meshes:[[{...primitive,uv:[0,0,2,0,0,1]}]]})).toThrow('native preview capabilities')
 expect(()=>decodeNativeModel({...packet,meshes:[[{...primitive,indices:Array.from({length:129*3},(_,i)=>i%3)}]]})).toThrow('native preview capabilities')
 expect(()=>decodeNativeModel({...packet,meshes:[[{...primitive,texture:1}]]})).toThrow('native preview capabilities')
})
