import {useState} from 'react'
import {Modal,Platform,Pressable,StyleSheet,Text,View} from 'react-native'
import {WebView} from 'react-native-webview'
import {SafeAreaView} from 'react-native-safe-area-context'
import {absoluteUrl} from '../api/client'
import {readServiceMapMessage,serviceMapUrl} from '../lib/service-map-bridge'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'

export function ServiceMapPicker({onPick,onClose,country='GH'}:{country?:string;onPick:(latitude:number,longitude:number)=>void;onClose:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)
 const url=serviceMapUrl(absoluteUrl('/service-location-map'),country)
 const [failed,setFailed]=useState(false)
 return <Modal visible animationType="slide" onRequestClose={onClose}>
  <SafeAreaView style={styles.wrap}>
   <View style={styles.header}><Text style={styles.title}>Select location on map</Text><Pressable accessibilityRole="button" onPress={onClose} style={styles.button}><Text style={styles.body}>Close</Text></Pressable></View>
   {url&&!failed&&Platform.OS!=='web'?<WebView style={{flex:1}} source={{uri:url}} originWhitelist={[new URL(url).origin]}
    onShouldStartLoadWithRequest={request=>request.url===url}
    javaScriptEnabled domStorageEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
    geolocationEnabled={false} mixedContentMode="never" allowFileAccess={false} setSupportMultipleWindows={false}
    applicationNameForUserAgent="iEventPlux/0.1 (+https://ieventplux.lightworldtech.com)" cacheEnabled
    onError={()=>setFailed(true)} onHttpError={e=>{if(e.nativeEvent.url===url)setFailed(true)}}
    onMessage={e=>{const m=readServiceMapMessage(e.nativeEvent.data,e.nativeEvent.url,url,country);if(m?.type==='cancel')onClose();else if(m?.type==='community-pin')onPick(m.latitude,m.longitude)}}
   />:<View style={{padding:16}}><Text accessibilityRole="alert" style={styles.body}>Map unavailable. Close it and use GPS, community search or enter map coordinates manually.</Text></View>}
  </SafeAreaView>
 </Modal>
}
const baseStyles=StyleSheet.create({wrap:{flex:1,backgroundColor:'#fff'},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:12,gap:10},title:{fontSize:17,fontWeight:'700',color:'#16382f'},body:{fontSize:14,color:'#16382f'},button:{padding:12,borderWidth:1,borderRadius:10,borderColor:'#d8e5e0'}})
