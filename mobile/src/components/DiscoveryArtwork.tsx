import {useState} from 'react'
import {Image,StyleSheet,Text,View,type ViewStyle} from 'react-native'
import {absoluteUrl} from '../api/client'
import {TileGlyph,mobileDesign} from '../ui/PremiumUI'
export function DiscoveryArtwork({uri,title,kind='event',style,resizeMode='cover',neutralSurface=false}:{uri?:string|null;title:string;kind?:'event'|'store'|'spark'|'live';style?:ViewStyle;resizeMode?:'cover'|'contain';neutralSurface?:boolean}){
 const source=uri?absoluteUrl(uri):null
 const [failed,setFailed]=useState<string|null>(null),[loaded,setLoaded]=useState<string|null>(null)
 return <View style={[base.cover,style]}>
 {(!source||failed===source||loaded!==source)?<View style={[base.fallback,neutralSurface&&base.neutralFallback]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><TileGlyph kind={kind} size={36}/><Text style={base.title} numberOfLines={2}>{title}</Text></View>:null}{source&&failed!==source?<Image key={source} source={{uri:source}} style={StyleSheet.absoluteFillObject} resizeMode={resizeMode} accessibilityLabel={title+' artwork'} onLoad={()=>setLoaded(source)} onError={()=>setFailed(source)}/>:null}
 </View>
}
const base=StyleSheet.create({cover:{overflow:'hidden',backgroundColor:mobileDesign.forest},fallback:{flex:1,alignItems:'center',justifyContent:'center',padding:8,gap:5},neutralFallback:{backgroundColor:mobileDesign.forest},title:{color:'#fff',fontSize:12,fontWeight:'600',textAlign:'center'}})
