import {Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import Svg,{Defs,LinearGradient,Rect,Stop} from 'react-native-svg'
import {DiscoveryArtwork} from './DiscoveryArtwork'
import {formatDate,formatMinor,type DiscoveryEventCard} from '../api/client'
import {discoveryLocation,discoveryPriceLabel} from '../lib/discovery-filters'
/** Owner reference 1: a compact, photographic landscape card with readable
 * metadata over the image, a high-contrast pill and real event data.
 * The press opens details, never implies a completed booking. */
const palettes=[['#096e78','#a32d60'],['#13583a','#006a76'],['#972f57','#a64f30']]
export function ReferenceEventCard({event,index,onOpen}:{event:DiscoveryEventCard;index:number;onOpen:()=>void}){
 const {fontScale}=useWindowDimensions(),colors=palettes[index%palettes.length]!
 const price=discoveryPriceLabel(event.ticketTypes??[],formatMinor)
 return <Pressable accessibilityRole="button" accessibilityLabel={'View '+event.title+', '+formatDate(event.startsAt)+', '+price} onPress={onOpen} style={({pressed})=>[styles.card,{minHeight:Math.max(166,Math.ceil(114*fontScale)+56)},pressed&&{opacity:.86}]}>
  <DiscoveryArtwork uri={event.coverImageUrl} title={event.title} style={StyleSheet.absoluteFillObject}/>
  <View pointerEvents="none" style={StyleSheet.absoluteFillObject}><Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"><Defs><LinearGradient id="tint" x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0" stopColor={colors[0]} stopOpacity=".60"/><Stop offset="1" stopColor={colors[1]} stopOpacity=".30"/></LinearGradient><LinearGradient id="shade" x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0" stopColor="#081018" stopOpacity=".02"/><Stop offset=".38" stopColor="#081018" stopOpacity=".24"/><Stop offset="1" stopColor="#081018" stopOpacity=".95"/></LinearGradient></Defs><Rect width="100" height="100" fill="url(#tint)"/><Rect width="100" height="100" fill="url(#shade)"/></Svg></View>
  <View style={styles.top}><View style={styles.tag}><Text style={styles.tagText}>{event.mode==='VIRTUAL'||event.mode==='ONLINE'?'ONLINE':event.mode==='HYBRID'?'HYBRID':'EVENT'}</Text></View></View>
  <View style={styles.body}><Text numberOfLines={2} style={styles.title}>{event.title}</Text><Text numberOfLines={2} style={styles.meta}>{formatDate(event.startsAt)} · {discoveryLocation(event)}</Text><View style={styles.footer}><Text numberOfLines={2} style={styles.price}>{price}</Text><View style={styles.action}><Text style={styles.actionText}>View event ›</Text></View></View></View>
 </Pressable>
}
const styles=StyleSheet.create({card:{position:'relative',overflow:'hidden',borderRadius:17,backgroundColor:'#17343d',padding:12,justifyContent:'space-between',marginBottom:2},top:{flexDirection:'row',justifyContent:'flex-end'},tag:{backgroundColor:'#101c2cbb',paddingHorizontal:9,paddingVertical:4,borderRadius:12},tagText:{color:'#fff',fontSize:10,fontWeight:'700',letterSpacing:.5},body:{gap:3},title:{fontSize:21,lineHeight:26,fontWeight:'800',color:'#fff',letterSpacing:-.3},meta:{fontSize:12,lineHeight:17,color:'#f4f6f8',fontWeight:'500'},footer:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},price:{flex:1,minWidth:80,fontSize:13,fontWeight:'700',color:'#fff'},action:{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:24,backgroundColor:'#fff'},actionText:{fontSize:12,fontWeight:'800',color:'#15212d'}})
