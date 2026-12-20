import {useEffect,useRef,useState} from 'react'
import {Pressable,StyleSheet,Text,TextInput,View,Linking} from 'react-native'
import * as Location from 'expo-location'
import {api,type ServiceArea} from '../api/client'
import {ServiceMapPicker} from './ServiceMapPicker'
import {COUNTRIES} from '../lib/service-countries'
import {SelectField} from '../ui/SelectField'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
type Pin={latitude:number;longitude:number}
const regions=['Ahafo','Ashanti','Bono','Bono East','Central','Eastern','Greater Accra','North East','Northern','Oti','Savannah','Upper East','Upper West','Volta','Western','Western North']
export function ServiceLocationPicker({value,selected,onChange,disabled=false,allowMissing=false,country='GH'}:{value:string;selected:ServiceArea|null;onChange:(name:string,area:ServiceArea|null)=>void;disabled?:boolean;allowMissing?:boolean;country?:string}){
 const styles=useAdaptiveStyles(baseStyles)
 const [region,setRegion]=useState(''),[items,setItems]=useState<ServiceArea[]>([]),[loading,setLoading]=useState(false),[notice,setNotice]=useState(''),[pin,setPin]=useState<Pin|null>(null),[positionMode,setPositionMode]=useState(false),[attested,setAttested]=useState(false),[requested,setRequested]=useState(false),[mapOpen,setMapOpen]=useState(false),[manualPin,setManualPin]=useState(false),[lat,setLat]=useState(''),[lon,setLon]=useState('')
 const generation=useRef(0),mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++}},[])
 useEffect(()=>{
  if(positionMode)return
  if(selected||value.trim().length<2){setItems([]);setLoading(false);return}
  const token=++generation.current;setItems([]);setNotice('');setLoading(true)
  const timer=setTimeout(()=>{api.serviceAreas.list(region,value.trim(),true,country).then(r=>{if(mounted.current&&token===generation.current)setItems(r.items)}).catch(e=>{if(mounted.current&&token===generation.current)setNotice(e instanceof Error?e.message:'Location search unavailable.')}).finally(()=>{if(mounted.current&&token===generation.current)setLoading(false)})},350)
  return()=>{clearTimeout(timer)}
 },[value,region,selected,positionMode,country])
 const change=(v:string)=>{generation.current++;setItems([]);setPositionMode(false);setNotice('');setRequested(false);setAttested(false);onChange(v,null)}
 async function lookup(latitude:number,longitude:number){
  if(!mounted.current)return
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||country==='GH'&&(latitude<4||latitude>12||longitude< -4||longitude>2)){setLoading(false);setNotice('Choose a valid location in the selected country.');return}
  const token=++generation.current,next={latitude:Math.round(latitude*100)/100,longitude:Math.round(longitude*100)/100}
  setPositionMode(true);setPin(next);if(selected)onChange(value,null);setItems([]);setNotice('');setRequested(false);setAttested(false);setLoading(true)
  try{const r=await api.serviceAreas.position(country==='GH'?next:{...next,country});if(mounted.current&&token===generation.current){setItems(r.items);setNotice(r.items.length?'Select the public community that matches your location.':'No nearby mapped community. Enter its public name and region.')}}catch(e){if(mounted.current&&token===generation.current)setNotice(e instanceof Error?e.message:'Location lookup unavailable.')}finally{if(mounted.current&&token===generation.current)setLoading(false)}
 }
 async function gps(){
  const token=++generation.current;setLoading(true);setNotice('')
  try{const p=await Location.requestForegroundPermissionsAsync();if(!p.granted)throw new Error('Location permission denied. Type your community or enter a map pin.');const pos=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});if(mounted.current&&token===generation.current)await lookup(pos.coords.latitude,pos.coords.longitude)}catch(e){if(mounted.current&&token===generation.current){setLoading(false);setNotice(e instanceof Error?e.message:'Location unavailable.')}}
 }
 function pick(a:ServiceArea){generation.current++;setPin(null);setPositionMode(false);setItems([]);setNotice('');setLoading(false);onChange(a.name,a)}
 async function request(){
  const token=++generation.current;setLoading(true);setNotice('')
  try{const r=await api.serviceAreas.request({name:value.trim(),region,latitude:pin?.latitude??null,longitude:pin?.longitude??null,attested:true});if(mounted.current&&token===generation.current){setRequested(true);setNotice(r.status==='PREVIOUSLY_REVIEWED'?'This locality has already been reviewed. Contact support.':r.status==='ALREADY_AVAILABLE'?'This locality already exists. Search again.':'Location submitted for review. Manual registration may continue.')}}catch(e){if(mounted.current&&token===generation.current)setNotice(e instanceof Error?e.message:'Location request failed.')}finally{if(mounted.current&&token===generation.current)setLoading(false)}
 }
 const button=(title:string,onPress:()=>void,off=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled:off}} disabled={off} onPress={onPress} style={[styles.button,off&&{opacity:.45}]}><Text style={styles.buttonText}>{title}</Text></Pressable>
 return <View style={styles.wrap}><Text style={styles.title}>Community / town</Text><TextInput style={styles.input} value={value} onChangeText={change} editable={!disabled} placeholder={country==='GH'?'Start typing, e.g. Ashaiman':'Start typing a town or city'} accessibilityLabel="Community name" placeholderTextColor={styles.body.color} maxLength={100}/><View style={styles.row}>{button('Use current location',()=>void gps(),disabled||loading)}{button('Choose on map',()=>setMapOpen(true),disabled||loading)}{button(manualPin?'Hide map pin':'Enter map pin',()=>setManualPin(v=>!v),disabled||loading)}</View>
 {mapOpen&&<ServiceMapPicker country={country} onClose={()=>setMapOpen(false)} onPick={(latitude,longitude)=>{setMapOpen(false);void lookup(latitude,longitude)}}/>}
 {manualPin&&<View style={styles.wrap}><Text style={styles.body}>Copy the latitude and longitude from your map app. Only a rounded point is sent.</Text><View style={styles.row}><TextInput style={[styles.input,{flex:1}]} value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" placeholder="Latitude" accessibilityLabel="Latitude" placeholderTextColor={styles.body.color}/><TextInput style={[styles.input,{flex:1}]} value={lon} onChangeText={setLon} keyboardType="numbers-and-punctuation" placeholder="Longitude" accessibilityLabel="Longitude" placeholderTextColor={styles.body.color}/></View>{button('Find community near pin',()=>void lookup(Number(lat),Number(lon)),disabled||loading||!lat.trim()||!lon.trim())}</View>}
 {country==='GH'&&<SelectField label="Filter by region" value={region} disabled={disabled||loading} options={[{value:'',label:'All regions'},...regions.map(r=>({value:r,label:r}))]} onChange={r=>{generation.current++;setRegion(r);setPositionMode(false);setItems([]);setNotice('');setAttested(false);setRequested(false);if(selected)onChange(value,null)}}/>}
 {!!selected&&<Text style={styles.body}>Selected: {selected.name}, {selected.region}</Text>}{loading&&<Text style={styles.body}>Searching locations…</Text>}
 {!loading&&items.map(a=><Pressable key={a.id} accessibilityRole="button" disabled={disabled} onPress={()=>pick(a)} style={styles.suggestion}><Text style={styles.title}>{a.name}</Text><Text style={styles.body}>{a.region}, {COUNTRIES.find(c=>c.code===country)?.name??country}</Text></Pressable>)}
 {!selected&&!loading&&value.trim().length>=2&&!items.length&&!notice&&<Text style={styles.body}>No matching community. Check spelling, use GPS or enter its name manually.</Text>}
 {country==='GH'&&allowMissing&&!selected&&value.trim().length>=2&&<View style={styles.suggestion}>{pin&&<View style={styles.row}><Text style={styles.body}>Approximate map reference attached</Text>{button('Remove pin',()=>{setPin(null);setPositionMode(false)})}</View>}<Text style={styles.body}>Not on the map? Keep its name manually or request review. It cannot appear in proximity results until reviewed.</Text><Pressable accessibilityRole="checkbox" accessibilityState={{checked:attested}} onPress={()=>setAttested(v=>!v)}><Text style={styles.body}>{attested?'☑':'☐'} This is a public locality, not a private address.</Text></Pressable>{button('Request missing location',()=>void request(),disabled||loading||requested||!region||!attested)}</View>}
 {country!=='GH'&&<Text style={styles.body}>City/town suggestions support private registration. Keep the name manually if missing. Nearby provider discovery remains Ghana-only.</Text>}
 {!!notice&&<Text accessibilityRole="alert" style={styles.body}>{notice}</Text>}<Text style={styles.body}>Public data: <Text accessibilityRole="link" onPress={()=>void Linking.openURL('https://www.geonames.org/')} style={{textDecorationLine:'underline'}}>GeoNames (CC BY 4.0)</Text>. GPS is rounded; no live position is published.</Text></View>
}
const baseStyles=StyleSheet.create({wrap:{gap:8},row:{flexDirection:'row',flexWrap:'wrap',gap:8},title:{fontWeight:'700',fontSize:14,color:'#16382f'},body:{fontSize:12,lineHeight:18,color:'#23473b'},input:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:10,minHeight:44,padding:10,color:'#16382f'},suggestion:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:10,padding:10,gap:4},button:{borderWidth:1,borderColor:'#146b50',borderRadius:10,padding:10},buttonText:{fontSize:13,fontWeight:'700',color:'#146b50'}})
