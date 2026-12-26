import {PrivateLiveMap} from './PrivateLiveMap'
import {useEffect,useMemo,useState} from 'react'
import {AppState,Linking,Pressable,StyleSheet,Text,View} from 'react-native'
import {useIsFocused} from '@react-navigation/native'
import * as Location from 'expo-location'
import {api} from '../api/client'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {usePrivateRoadEstimate} from '../lib/use-private-road-estimate'
import {usePrivateLocation} from '../lib/use-private-location'
import {privateMapUrl,type PrivateLocationAction,type PrecisePoint} from '../lib/private-location'
async function position(start:boolean){
 const permission=start?await Location.requestForegroundPermissionsAsync():await Location.getForegroundPermissionsAsync()
 if(!permission.granted)throw Error('Foreground location permission is required.')
 const p=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High})
 if(p.coords.accuracy===null)throw Error('Location accuracy is unavailable.')
 return {latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,capturedAt:p.timestamp}
}
export function PrivateEnquiryLocation({id,owner,role}:{id:string;owner:string;role:'CUSTOMER'|'PROVIDER'}){
 const focused=useIsFocused(),[foreground,setForeground]=useState(AppState.currentState==='active'),s=useAdaptiveStyles(styles)
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));return()=>sub.remove()},[])
 const transport=useMemo(()=>({read:()=>api.privateEnquiryLocation.read(id,owner),write:(body:PrivateLocationAction)=>api.privateEnquiryLocation.write(id,owner,body),position}),[id,owner])
 const live=usePrivateLocation(role,focused&&foreground,transport),p=live.point
 const road=usePrivateRoadEstimate(role==='CUSTOMER'&&focused&&foreground&&live.viewing&&live.canEstimateRoad,id+':'+owner,{position:()=>position(true),estimate:(point:PrecisePoint)=>api.privateEnquiryLocation.estimate(id,owner,point)})
 const button=(label:string,fn:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={fn} style={[s.button,disabled&&{opacity:.5}]}><Text style={s.action}>{label}</Text></Pressable>
 return <View style={s.wrap}><Text style={s.title}>Private live location</Text><Text style={s.body}>{role==='PROVIDER'?'Share your precise GPS fix only with this enquiry customer. Foreground updates every 15 seconds; expires after at most 15 minutes. Stop anytime. The customer can open a snapshot in an external map or request an in-app road estimate where available.':'View the provider’s location only while they explicitly share it with you. Location sharing is not a booking or dispatch.'}</Text>
 {role==='PROVIDER'?(live.sharing?button('Stop sharing',()=>live.stop()):button(live.busy?'Finding location…':'Share my location with this customer',live.startSharing,live.busy)):(live.viewing?<>{p?<><PrivateLiveMap point={p} landmarks={live.landmarks}/><Text style={s.body}>Live fix · ±{Math.ceil(p.accuracy)} m · {new Date(p.capturedAt).toLocaleTimeString()}</Text><Text style={s.body}>{p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</Text>{live.canEstimateRoad&&<>{button(road.busy?'Estimating route…':'Estimate drive to my location',()=>void road.request(),road.busy)}<Text style={s.body}>Uses your current GPS fix once on iEventPlux’s routing server. Your location is not shared with the provider. Does not include live traffic.</Text>{!!(road.label??road.status)&&<Text accessibilityLiveRegion="polite" style={s.body}>{road.label??road.status}</Text>}</>}{button('Open current fix in Google Maps',()=>{void Linking.openURL(privateMapUrl(p)).catch(()=>{})})}<Text style={s.body}>Opening Maps sends this location to Google. The map shows a snapshot, not continuous tracking.</Text></>:<Text style={s.body}>No fresh shared location.</Text>}{button('Close location view',()=>live.stop('Location view closed.'))}</>:button('View shared location',live.startViewing))}
 {!!live.notice&&<Text accessibilityLiveRegion="polite" style={s.body}>{live.notice}</Text>}</View>
}
const styles=StyleSheet.create({wrap:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,padding:10,gap:8},title:{fontWeight:'700',fontSize:15,color:'#16382f'},body:{fontSize:13,lineHeight:19,color:'#23473b'},button:{borderWidth:1,borderColor:'#146b50',borderRadius:10,padding:12,minHeight:44},action:{fontWeight:'700',color:'#146b50',fontSize:14}})
