import {textSlot} from '../lib/card-slots'
import {Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import Svg,{Path,Circle} from 'react-native-svg'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {mobileDesign} from '../ui/PremiumUI'
export function ServiceGlyph({category}:{category:string}){
 const key=category.toLowerCase(),clean=key.includes('clean')||key.includes('waste'),transport=/taxi|trotro|bus|transport|charter/.test(key),camera=/photo|video/.test(key),equipment=/equipment|sound/.test(key),water=/water|plumb/.test(key)
 const color=clean?'#087a6d':transport?'#365f9b':camera?'#8053a5':equipment?'#b16c28':water?'#3476a9':'#7560a5'
 return <View style={[base.glyph,{backgroundColor:clean?'#dff5ed':transport?'#e3edf9':camera?'#f1e7f9':equipment?'#f9ecd8':water?'#e4f1ff':'#eee9fa'}]}><Svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
 {clean?<Path d="M4 19h16l-3-6H7zM12 13V3m-4 10 1 6m7-6-1 6M4 4v4M2 6h4M20 3v4m-2-2h4"/>:transport?<><Path d="M3 17v-6l2-5h14l2 5v6H3zm0-6h18M7 17v3m10-3v3"/><Circle cx={7} cy={14} r={1}/><Circle cx={17} cy={14} r={1}/></>:camera?<><Path d="M3 7h4l2-3h6l2 3h4v13H3z"/><Circle cx={12} cy={13} r={4}/></>:equipment?<><Path d="M5 3h14v18H5z"/><Circle cx={12} cy={8} r={2}/><Circle cx={12} cy={15} r={4}/></>:water?<Path d="M12 3c-2 4-7 8-7 13a7 7 0 0 0 14 0c0-5-5-9-7-13zM9 17c0 2 2 3 3 3"/>:<Path d="M14 5l5-3 3 3-3 5-4 1L6 21l-3-3 10-9z"/>}
 </Svg></View>
}
export function ServiceProviderCard({name,category,location,available,onQuote}:{name:string;category:string;location:string;available:boolean;onQuote?:()=>void}){
 const s=useAdaptiveStyles(base),{fontScale}=useWindowDimensions()
 return <View style={s.card}><ServiceGlyph category={category}/><Text style={[s.name,{height:textSlot(2,19,fontScale)}]} numberOfLines={2} ellipsizeMode="tail">{name}</Text><Text style={[s.meta,{height:textSlot(2,16,fontScale)}]} numberOfLines={2}>{category} · {location}</Text><Text style={[s.review,{height:textSlot(2,16,fontScale),lineHeight:16}]} numberOfLines={2}>Reviewed profile</Text><Text numberOfLines={2} style={[available?s.available:s.meta,{height:textSlot(2,16,fontScale),lineHeight:16}]}>{available?'Recently confirmed':'Availability unconfirmed'}</Text>{onQuote&&<Pressable accessibilityRole="button" accessibilityLabel={'Request quotation from '+name} style={s.action} onPress={onQuote}><Text style={[s.actionText,{minHeight:textSlot(2,16,fontScale),lineHeight:16}]} numberOfLines={2}>Get quote ›</Text></Pressable>}</View>
}
const base=StyleSheet.create({card:{flex:1,backgroundColor:'#fff',borderColor:mobileDesign.border,borderWidth:1,borderRadius:14,padding:10,gap:5},glyph:{height:58,borderRadius:10,alignItems:'center',justifyContent:'center'},name:{fontSize:14,lineHeight:19,fontWeight:'800',color:mobileDesign.ink},meta:{fontSize:12,lineHeight:16,color:mobileDesign.inkMuted},review:{fontSize:11,fontWeight:'600',color:mobileDesign.emerald},available:{fontSize:11,color:mobileDesign.emerald},action:{alignSelf:'flex-start',minHeight:44,justifyContent:'center',paddingHorizontal:10,borderRadius:22,backgroundColor:mobileDesign.mintSoft,marginTop:'auto'},actionText:{fontSize:12,fontWeight:'700',color:mobileDesign.emerald}})
