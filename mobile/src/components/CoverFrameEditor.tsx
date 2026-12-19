import {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,Image,Modal,Pressable,ScrollView,Text,View} from 'react-native'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {studioStyles} from '../ui/StudioForm'
import {mobileDesign,PremiumButton} from '../ui/PremiumUI'
import {coverRect,moveCover,DEFAULT_COVER_FRAME,type CoverFrame} from '../lib/cover-frame'

export function CoverFrameEditor({uri,busy,onCancel,onApply}:{uri:string;busy:boolean;onCancel:()=>void;onApply:(frame:CoverFrame)=>void}){
 const s=useAdaptiveStyles(studioStyles),[size,setSize]=useState<{width:number;height:number}|null>(null),[error,setError]=useState(''),[viewport,setViewport]=useState(0),[frame,setFrame]=useState(DEFAULT_COVER_FRAME)
 const drag=useRef<{x:number;y:number;frame:CoverFrame}|null>(null)
 useEffect(()=>{let mounted=true;Image.getSize(uri,(width,height)=>{if(!mounted)return;if(width<16||height<9||width*height>15_000_000)setError('Choose an image between 16 × 9 pixels and 15 megapixels.');else setSize({width,height})},()=>{if(mounted)setError('This image could not be opened.')});return()=>{mounted=false}},[uri])
 const maxZoom=size?Math.min(3,Math.floor(Math.min(size.width/16,size.height/9))):1
 const rect=size?coverRect(size.width,size.height,frame):null
 const scale=rect&&viewport?viewport/rect.width:0
 const zoom=(delta:number)=>setFrame(v=>({...v,zoom:Math.min(maxZoom,Math.max(1,v.zoom+delta))}))
 const move=(dx:number,dy:number)=>{if(size&&viewport)setFrame(v=>moveCover(v,size.width,size.height,viewport,dx,dy))}
 return <Modal visible transparent animationType="fade" onRequestClose={()=>{if(!busy)onCancel()}}>
  <View style={{flex:1,justifyContent:'center',padding:12,backgroundColor:'rgba(0,0,0,.6)'}}>
   <ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:'90%'}} contentContainerStyle={{flexGrow:1,justifyContent:'center'}}>
    <View accessibilityViewIsModal style={[s.card,{gap:12,padding:14}]}>
     <Text style={[s.title,{fontSize:20}]}>Adjust event cover</Text>
     <Text style={s.muted}>Drag to position the photo. Use zoom or the arrow controls to refine the 16:9 cover. The cropped image is saved when you apply.</Text>
     {error?<Text accessibilityRole="alert" style={s.title}>{error}</Text>:!size?<ActivityIndicator color={mobileDesign.emerald}/>:<View accessibilityLabel="Cover crop preview" onLayout={e=>setViewport(e.nativeEvent.layout.width)} style={{width:'100%',aspectRatio:16/9,overflow:'hidden',borderRadius:10,backgroundColor:s.screen.backgroundColor}}
      onStartShouldSetResponder={()=>!busy} onResponderTerminationRequest={()=>false} onResponderGrant={e=>{drag.current={x:e.nativeEvent.pageX,y:e.nativeEvent.pageY,frame}}} onResponderMove={e=>{const start=drag.current;if(start&&viewport)setFrame(moveCover(start.frame,size.width,size.height,viewport,e.nativeEvent.pageX-start.x,e.nativeEvent.pageY-start.y))}} onResponderRelease={()=>{drag.current=null}} onResponderTerminate={()=>{drag.current=null}}>
      {rect&&scale>0?<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0}}><Image source={{uri}} resizeMode="stretch" onError={()=>setError('This image could not be displayed.')} style={{position:'absolute',width:size.width*scale,height:size.height*scale,left:-rect.left*scale,top:-rect.top*scale}}/></View>:null}
     </View>}
     {size&&!error?<><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><PremiumButton label="Zoom out" secondary disabled={busy||frame.zoom<=1} onPress={()=>zoom(-.25)}/><Text style={s.title}>{Math.round(frame.zoom*100)}%</Text><PremiumButton label="Zoom in" secondary disabled={busy||frame.zoom>=maxZoom} onPress={()=>zoom(.25)}/></View>
     <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{[{label:'Move left',symbol:'←',dx:-20,dy:0},{label:'Move right',symbol:'→',dx:20,dy:0},{label:'Move up',symbol:'↑',dx:0,dy:-20},{label:'Move down',symbol:'↓',dx:0,dy:20}].map(b=><Pressable key={b.label} accessibilityRole="button" accessibilityLabel={b.label} disabled={busy} onPress={()=>move(b.dx,b.dy)} style={[s.card,{padding:8,minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}]}><Text style={s.title}>{b.symbol}</Text></Pressable>)}</View><PremiumButton label="Reset framing" secondary disabled={busy} onPress={()=>setFrame(DEFAULT_COVER_FRAME)}/></>:null}
     <PremiumButton label={busy?'Saving cover…':'Apply cover'} disabled={busy||!size||!!error||viewport<=0} onPress={()=>onApply(frame)}/><PremiumButton label="Cancel" secondary disabled={busy} onPress={onCancel}/>
    </View>
   </ScrollView>
  </View>
 </Modal>
}
