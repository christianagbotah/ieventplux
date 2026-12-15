import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Modal,Pressable,StyleSheet,Text,View} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {useIsFocused} from '@react-navigation/native'
import Svg,{Polygon} from 'react-native-svg'
import {api} from '../api/client'
import {useSession} from '../store/session'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {mobileDesign} from '../ui/PremiumUI'
import {adjustNativeCamera,decodeNativeModel,defaultNativeCamera,projectNativeModel,type NativeCamera} from '../lib/native-product-model'

export function NativeProductModel({id,name}:{id:string;name:string}){
 const s=useAdaptiveStyles(base),focused=useIsFocused(),{user,status}=useSession()
 const scope=(user?.id??'guest')+':'+status
 const [model,setModel]=useState<{revision:string;origin?:string}|null>(null),[faces,setFaces]=useState<ReturnType<typeof decodeNativeModel>|null>(null)
 const [textured,setTextured]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[camera,setCamera]=useState(defaultNativeCamera)
 const epoch=useRef(0),request=useRef<AbortController|null>(null),lock=useRef(false)
 const pointer=useRef<{x:number;y:number}|null>(null)
 const cancel=useCallback(()=>{epoch.current++;request.current?.abort();request.current=null;lock.current=false;pointer.current=null},[])
 useEffect(()=>{
  cancel();setModel(null);setFaces(null);setTextured(false);setBusy(false);setError('');setCamera(defaultNativeCamera)
  if(!focused||status==='restoring'||status==='error')return
  const current=epoch.current,abort=new AbortController()
  request.current=abort
  void api.marketplace.productModel(id,false,abort.signal).then(result=>{
   if(current===epoch.current&&!abort.signal.aborted&&result.model?.status==='PUBLISHED')setModel({revision:result.model.revision,origin:result.model.origin})
  }).catch(()=>{/* Older servers, absent models and offline browsing retain photography. */})
  return cancel
 },[id,scope,focused,status,cancel])
 const close=()=>{cancel();setFaces(null);setTextured(false);setBusy(false);setError('');setCamera(defaultNativeCamera)}
 const open=async()=>{
  if(lock.current||!model||!focused)return
  cancel();const current=epoch.current,abort=new AbortController()
  request.current=abort;lock.current=true;setBusy(true);setError('')
  try{
   const result=await api.marketplace.productModel(id,true,abort.signal)
   if(current!==epoch.current||abort.signal.aborted)return
   if(!result.model||result.model.status!=='PUBLISHED'||result.model.revision!==model.revision||!result.packet){setModel(null);throw Error('Model changed. Reopen the product to check availability.')}
   const geometry=decodeNativeModel(result.packet)
   setTextured(Array.isArray((result.packet as {textures?:unknown}).textures)&&((result.packet as {textures:unknown[]}).textures.length>0));setModel({revision:result.model.revision,origin:result.model.origin});setCamera(defaultNativeCamera);setFaces(geometry)
  }catch(e){if(current===epoch.current&&!abort.signal.aborted)setError('This 3D model cannot be displayed here. Use the product photos or the web viewer.')}
  finally{if(current===epoch.current){lock.current=false;request.current=null;setBusy(false)}}
 }
 const move=(delta:Partial<NativeCamera>)=>setCamera(c=>adjustNativeCamera(c,delta))
 const projected=useMemo(()=>faces?projectNativeModel(faces,camera):[],[faces,camera])
 const control=(label:string,text:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPress={action} style={[s.control,disabled&&s.disabled]}><Text style={s.buttonText}>{text}</Text></Pressable>
 if(!model&&!error)return null
 return <View style={s.panel}>
  {model&&<Pressable accessibilityRole="button" accessibilityLabel="View 3D model" accessibilityState={{busy,disabled:busy}} disabled={busy} onPress={()=>void open()} style={s.control}><Text style={s.buttonText}>{busy?'Loading 3D model…':'View 3D model'}</Text></Pressable>}
  {model?.origin==='AI_ASSISTED'&&<Text style={s.hint}>AI-assisted approximation. Compare with actual product photos.</Text>}
  {!!error&&<Text accessibilityLiveRegion="polite" style={s.hint}>{error}</Text>}
  <Modal visible={!!faces&&focused} animationType="fade" onRequestClose={close} presentationStyle="fullScreen">
   <SafeAreaView style={s.modal} edges={['top','bottom','left','right']}>
    <View style={s.toolbar}><Text numberOfLines={2} style={s.title}>{name}</Text>{control('Back to photos','Close ×',close)}</View>
    <View style={s.canvas} accessibilityLabel="Interactive 3D product geometry"
     onStartShouldSetResponder={()=>true} onMoveShouldSetResponder={()=>true}
     onResponderGrant={e=>{pointer.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY}}}
     onResponderMove={e=>{const p=pointer.current;if(!p)return;const x=e.nativeEvent.pageX,y=e.nativeEvent.pageY;move({yaw:(x-p.x)*.6,pitch:(y-p.y)*.6});pointer.current={x,y}}}
     onResponderRelease={()=>{pointer.current=null}} onResponderTerminate={()=>{pointer.current=null}}>
     <Svg width="100%" height="100%" viewBox="0 0 300 300">{projected.map(f=><Polygon key={f.id} points={f.points} fill={f.color}/>)}</Svg>
    </View>
    {model?.origin==='AI_ASSISTED'&&<Text style={s.hint}>AI-assisted approximation · Unseen details may differ.</Text>}
    <View style={s.tools}>{control('Rotate left','←',()=>move({yaw:-15}))}{control('Rotate right','→',()=>move({yaw:15}))}{control('Tilt up','↑',()=>move({pitch:-15}))}{control('Tilt down','↓',()=>move({pitch:15}))}{control('Zoom out','−',()=>move({zoom:-.2}),camera.zoom<=.6)}{control('Zoom in','+',()=>move({zoom:.2}),camera.zoom>=2.5)}{control('Reset view','Reset',()=>setCamera(defaultNativeCamera))}</View>
    <Text style={s.hint}>Drag or use the controls to inspect the model. {textured?'Approximate low-poly surface texture preview; consult the web viewer and product photos for detail.':'Simplified low-poly geometry preview; consult the product photos for appearance.'}</Text>
   </SafeAreaView>
  </Modal>
 </View>
}
const base=StyleSheet.create({
 panel:{gap:6,paddingHorizontal:10,paddingBottom:6},
 modal:{flex:1,backgroundColor:mobileDesign.canvas,padding:12,gap:10},
 toolbar:{flexDirection:'row',alignItems:'center',gap:8},
 title:{flex:1,color:mobileDesign.ink,fontSize:18,fontWeight:'800'},
 canvas:{flex:1,backgroundColor:mobileDesign.white,borderRadius:14,overflow:'hidden',minHeight:120},
 tools:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:6},
 control:{minHeight:44,minWidth:44,paddingHorizontal:10,borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,backgroundColor:mobileDesign.white,alignItems:'center',justifyContent:'center'},
 buttonText:{color:mobileDesign.ink,fontSize:14,fontWeight:'700'},
 hint:{color:mobileDesign.inkMuted,fontSize:12,lineHeight:18,textAlign:'center'},
 disabled:{opacity:.4},
})
