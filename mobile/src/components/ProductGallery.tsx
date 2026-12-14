import {useEffect,useRef,useState} from 'react'
import {Image,Modal,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions,type GestureResponderEvent} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {useFocusEffect} from '@react-navigation/native'
import {useCallback} from 'react'
import {absoluteUrl} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {mobileDesign,TileGlyph} from '../ui/PremiumUI'
import {DiscoveryArtwork} from './DiscoveryArtwork'
import {clampProductZoom,nextProductPhoto,productPhotos} from '../lib/product-detail'
function GalleryImage({uri,label,thumbnail=false,transform}:{uri:string;label?:string;thumbnail?:boolean;transform?:import('react-native').ImageStyle['transform']}){
 const [failed,setFailed]=useState(false)
 const source=absoluteUrl(uri)
 if(failed||!source)return <View accessibilityRole="image" accessibilityLabel={label?'Photo unavailable: '+label:undefined} style={{flex:1,width:'100%',alignItems:'center',justifyContent:'center',backgroundColor:mobileDesign.forest,padding:4,gap:4}}><TileGlyph kind="store" size={thumbnail?22:42}/>{!thumbnail&&<Text style={{color:'#fff',fontSize:13}}>Photo unavailable</Text>}</View>
 return <Image accessibilityLabel={label} source={{uri:source}} resizeMode="contain" style={{width:'100%',height:'100%',...(transform?{transform}:{})}} onError={()=>setFailed(true)}/>
}
type Point={x:number;y:number}
export function ProductGallery({images,name}:{images:unknown;name:string}){
 const s=useAdaptiveStyles(base),{height}=useWindowDimensions()
 const photos=productPhotos(images),photoKey=JSON.stringify(photos)
 const [index,setIndex]=useState(0),[open,setOpen]=useState(false),[zoom,setZoom]=useState(1),[offset,setOffset]=useState<Point>({x:0,y:0})
 const frame=useRef({width:1,height:1}),live=useRef({zoom:1,offset:{x:0,y:0}}),gesture=useRef({distance:0,zoom:1,offset:{x:0,y:0},pinched:false,start:{x:0,y:0}})
 const selected=Math.min(index,Math.max(0,photos.length-1))
 const reset=useCallback(()=>{live.current={zoom:1,offset:{x:0,y:0}};setZoom(1);setOffset({x:0,y:0})},[])
 const choose=(i:number)=>{setIndex(i);reset()}
 const close=()=>{setOpen(false);reset()}
 useEffect(()=>{setIndex(0);setOpen(false);reset()},[photoKey,reset])
 useFocusEffect(useCallback(()=>()=>{setOpen(false);reset()},[setOpen,reset]))
 const move=(z:number,p:Point)=>{
  const next=clampProductZoom(z),maxX=frame.current.width*(next-1)/2,maxY=frame.current.height*(next-1)/2
  const bounded={x:Math.max(-maxX,Math.min(maxX,p.x)),y:Math.max(-maxY,Math.min(maxY,p.y))}
  live.current={zoom:next,offset:bounded};setZoom(next);setOffset(bounded)
 }
 const grant=(event:GestureResponderEvent)=>{
  const {pageX,pageY}=event.nativeEvent
  gesture.current={distance:0,zoom:live.current.zoom,offset:live.current.offset,pinched:false,start:{x:pageX,y:pageY}}
 }
 const dragPhoto=(event:GestureResponderEvent)=>{
  const touches=event.nativeEvent.touches
  if(touches.length>=2){
   const [a,b]=touches
   if(!a||!b)return
   const d=Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY)
   if(!gesture.current.distance){gesture.current.distance=Math.max(1,d);gesture.current.zoom=live.current.zoom;gesture.current.pinched=true}
   move(gesture.current.zoom*d/gesture.current.distance,live.current.offset)
  }else if(!gesture.current.pinched&&live.current.zoom>1){
   const {pageX,pageY}=event.nativeEvent,g=gesture.current
   move(live.current.zoom,{x:g.offset.x+pageX-g.start.x,y:g.offset.y+pageY-g.start.y})
  }
 }
 const release=(event:GestureResponderEvent)=>{
  const {pageX,pageY}=event.nativeEvent,g=gesture.current,dx=pageX-g.start.x,dy=pageY-g.start.y
  if(!g.pinched&&live.current.zoom===1&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy))choose(nextProductPhoto(selected,dx<0?1:-1,photos.length))
 }
 const thumbRow=<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.thumbs}>{photos.map((uri,i)=><Pressable key={uri} accessibilityRole="button" accessibilityLabel={'Show photo '+(i+1)+' of '+photos.length} accessibilityState={{selected:i===selected}} onPress={()=>choose(i)} style={[s.thumb,i===selected&&s.activeThumb]}><GalleryImage key={uri} uri={uri} thumbnail/></Pressable>)}</ScrollView>
 return <View style={s.gallery}>
  <Pressable accessibilityRole="button" accessibilityLabel={'Enlarge '+name+' photo'} disabled={!photos.length} onPress={()=>{reset();setOpen(true)}}>
   <DiscoveryArtwork uri={photos[selected]} title={name} kind="store" style={s.main} resizeMode="contain"/>
   {!!photos.length&&<View style={s.badge}><Text style={s.badgeText}>{selected+1}/{photos.length} · Zoom ⤢</Text></View>}
  </Pressable>
  {photos.length>1?thumbRow:null}
  {!!photos.length&&<Text style={s.hint}>Tap photo to enlarge{photos.length>1?' · Select thumbnails to see other angles':''}.</Text>}
  <Modal visible={open&&photos.length>0} animationType="fade" onRequestClose={close} presentationStyle="fullScreen">
   <SafeAreaView style={s.modal} edges={['top','bottom','left','right']}>
    <View style={s.toolbar}><Text numberOfLines={2} style={s.modalTitle}>{name}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close product gallery" onPress={close} style={s.control}><Text style={s.controlText}>Close ×</Text></Pressable></View>
    <View onLayout={e=>{frame.current=e.nativeEvent.layout;move(live.current.zoom,live.current.offset)}} style={[s.viewer,{minHeight:Math.min(220,height*.35)}]} onStartShouldSetResponder={()=>true} onMoveShouldSetResponder={()=>true} onResponderGrant={grant} onResponderMove={dragPhoto} onResponderRelease={release} onResponderTerminationRequest={()=>true}>
     <GalleryImage key={photos[selected]} uri={photos[selected]??''} label={name+' enlarged photo '+(selected+1)} transform={[{translateX:offset.x},{translateY:offset.y},{scale:zoom}]}/>
    </View>
    <View style={s.tools}>
     <Pressable accessibilityRole="button" accessibilityLabel="Previous product photo" disabled={selected===0} onPress={()=>choose(selected-1)} style={[s.control,selected===0&&s.disabled]}><Text style={s.controlText}>‹</Text></Pressable>
     <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" disabled={zoom<=1} onPress={()=>move(zoom-.5,offset)} style={[s.control,zoom<=1&&s.disabled]}><Text style={s.controlText}>−</Text></Pressable>
     <Pressable accessibilityRole="button" accessibilityLabel="Reset image zoom" onPress={reset} style={s.control}><Text style={s.controlText}>{Math.round(zoom*100)}%</Text></Pressable>
     <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" disabled={zoom>=4} onPress={()=>move(zoom+.5,offset)} style={[s.control,zoom>=4&&s.disabled]}><Text style={s.controlText}>+</Text></Pressable>
     <Pressable accessibilityRole="button" accessibilityLabel="Next product photo" disabled={selected>=photos.length-1} onPress={()=>choose(selected+1)} style={[s.control,selected>=photos.length-1&&s.disabled]}><Text style={s.controlText}>›</Text></Pressable>
    </View>
    {photos.length>1?thumbRow:null}
    <Text style={s.hint}>Pinch to zoom, drag to pan, swipe at normal size. {selected+1} of {photos.length} photos.</Text>
   </SafeAreaView>
  </Modal>
 </View>
}
const base=StyleSheet.create({
 gallery:{gap:8},main:{width:'100%',aspectRatio:1,backgroundColor:mobileDesign.canvas,borderRadius:12},
 badge:{position:'absolute',right:8,bottom:8,backgroundColor:mobileDesign.white,borderRadius:20,paddingVertical:7,paddingHorizontal:10},badgeText:{color:mobileDesign.ink,fontSize:12,fontWeight:'700'},
 thumbs:{gap:8,paddingHorizontal:2,paddingVertical:3},thumb:{width:64,height:64,borderWidth:1,borderColor:mobileDesign.border,borderRadius:9,overflow:'hidden',backgroundColor:mobileDesign.canvas},activeThumb:{borderWidth:2,borderColor:mobileDesign.emerald},thumbImage:{width:'100%',height:'100%'},
 hint:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted,textAlign:'center',paddingHorizontal:8,paddingBottom:6},
 modal:{flex:1,backgroundColor:mobileDesign.canvas,padding:10,gap:8},toolbar:{flexDirection:'row',alignItems:'center',gap:8},modalTitle:{flex:1,fontSize:17,fontWeight:'800',color:mobileDesign.ink},
 viewer:{flex:1,overflow:'hidden',backgroundColor:mobileDesign.white,borderRadius:12},tools:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:6},control:{minWidth:44,minHeight:44,paddingHorizontal:9,justifyContent:'center',alignItems:'center',borderWidth:1,borderColor:mobileDesign.border,borderRadius:10,backgroundColor:mobileDesign.white},controlText:{color:mobileDesign.ink,fontSize:15,fontWeight:'700'},disabled:{opacity:.4}
})
