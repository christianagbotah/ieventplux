import type {NearbyMode} from '../lib/service-community-map'
import {useState} from 'react'
import {Platform,Text,View} from 'react-native'
import {WebView} from 'react-native-webview'
import {absoluteUrl} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {StyleSheet} from 'react-native'
export function NearbyCommunityMap({areaId,category,radiusKm,mode}:{areaId:string;category:string;radiusKm:string;mode:NearbyMode}){
 const s=useAdaptiveStyles(styles),[failed,setFailed]=useState(false)
 const url=absoluteUrl('/service-discovery-map?areaId='+encodeURIComponent(areaId)+'&category='+encodeURIComponent(category)+'&radiusKm='+encodeURIComponent(radiusKm)+'&mode='+mode)
 const valid=url&&url.startsWith('https://')&&Platform.OS!=='web'
 return <View style={s.wrap}>{valid&&!failed?<WebView style={{height:315,backgroundColor:'transparent'}} source={{uri:url}} originWhitelist={[new URL(url).origin]} onShouldStartLoadWithRequest={r=>r.url===url} javaScriptEnabled domStorageEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} geolocationEnabled={false} mixedContentMode="never" allowFileAccess={false} setSupportMultipleWindows={false} onError={()=>setFailed(true)} onHttpError={e=>{if(e.nativeEvent.url===url)setFailed(true)}}/>:<Text style={s.body}>Map unavailable. Nearby providers are shown below.</Text>}</View>
}
const styles=StyleSheet.create({wrap:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:14,overflow:'hidden',minHeight:50},body:{fontSize:12,color:'#23473b',padding:12}})
