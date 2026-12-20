import {communityDistanceLabel,nearbyModes,nearbyModeEmpty,type NearbyMode} from '../lib/service-community-map'
import {ServiceGlyph} from './ServiceProviderCard'
import {NearbyCommunityMap} from './NearbyCommunityMap'
import {SelectField} from '../ui/SelectField'
import {ServicePresencePanel} from './ServicePresencePanel'
import {ServiceLocationPicker} from './ServiceLocationPicker'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {useEffect,useRef,useState} from 'react'
import {useIsFocused} from '@react-navigation/native'
import {AppState,Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import {api,type ServiceArea,type ServiceAreaConsent,type NearbyServiceProvider} from '../api/client'
export function ServiceAreaPanel({providerId,category='',onQuote,onLocationChange,resetKey=0,presenceEligible=false}:{providerId?:string;presenceEligible?:boolean;category?:string;onQuote?:(p:NearbyServiceProvider)=>void;onLocationChange?:(name:string,selected:boolean)=>void;resetKey?:number}){
 const styles=useAdaptiveStyles(baseStyles),focused=useIsFocused()
 const {width,fontScale}=useWindowDimensions(),stacked=width<360||fontScale>1.25
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<ServiceArea|null>(null),[consent,setConsent]=useState<ServiceAreaConsent|null>(null),[optIn,setOptIn]=useState(false),[items,setItems]=useState<NearbyServiceProvider[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[loaded,setLoaded]=useState(!providerId)
 const [radiusKm,setRadiusKm]=useState('25')
 const [mode,setMode]=useState<NearbyMode>('AVAILABLE')
 const areaId=selected?.id??'',revision=useRef(0)
 useEffect(()=>{revision.current++;setQuery('');setSelected(null);setItems([]);setNotice('');setOptIn(false)},[resetKey])
 useEffect(()=>{let live=true;if(providerId)api.serviceAreas.consent(providerId).then(r=>{if(live){setConsent(r.consent);setLoaded(true)}}).catch(()=>{if(live)setNotice('Consent unavailable. Reopen this screen to retry.')});return()=>{live=false}},[providerId])
 useEffect(()=>{
  if(!focused||providerId||!areaId)return
  let live=true
  async function refresh(){
   if(AppState.currentState==='background'||AppState.currentState==='inactive')return
   const token=++revision.current
   try{const r=await api.serviceAreas.nearby(areaId,category,Number(radiusKm),mode);if(live&&token===revision.current){if(r.mode!==mode)throw Error('Availability filter unavailable. Update or retry.');setItems(r.items);setNotice(r.items.length?'Nearby community results refresh every 30 seconds.':nearbyModeEmpty(mode))}}catch(e){if(live&&token===revision.current){setItems([]);setNotice(e instanceof Error?e.message:'Nearby search unavailable.')}}
  }
  void refresh();const timer=setInterval(()=>void refresh(),30000)
  const subscription=AppState.addEventListener('change',state=>{if(state==='active')void refresh()})
  return()=>{live=false;revision.current++;clearInterval(timer);subscription.remove()}
 },[focused,providerId,areaId,category,radiusKm,mode])
 async function submit(){setBusy(true);setNotice('');try{if(providerId){const r=await api.serviceAreas.save(providerId,areaId);setConsent(r.consent);setOptIn(false);setNotice('Consent saved. You can withdraw it at any time.')}else{const r=await api.serviceAreas.nearby(areaId,category,Number(radiusKm),mode);if(r.mode!==mode)throw Error('Availability filter unavailable. Update or retry.');setItems(r.items);setNotice(r.items.length?'Community proximity results — not live locations.':'No matching providers in nearby communities.')}}catch(e){setItems([]);setNotice(e instanceof Error?e.message:'Request failed.')}finally{setBusy(false)}}
 async function revoke(){if(!providerId)return;setBusy(true);try{await api.serviceAreas.revoke(providerId);setConsent(null);setOptIn(false);setNotice('Proximity consent withdrawn.')}catch(e){setNotice(e instanceof Error?e.message:'Revocation failed.')}finally{setBusy(false)}}
 const button=(title:string,onPress:()=>void,disabled=busy)=><Pressable disabled={disabled} accessibilityRole="button" accessibilityState={{disabled}} onPress={onPress} style={[styles.button,disabled&&{opacity:.45}]}><Text style={styles.buttonText}>{title}</Text></Pressable>
 return <View style={styles.card}><Text style={styles.title}>{providerId?'Optional service-area visibility':'Explore nearby communities'}</Text><Text style={styles.body}>Find a public community by name or approximate GPS. Providers appear with consent; results use registered or explicitly shared current communities, never precise positions.</Text>{consent&&!consent.revokedAt&&<View style={styles.section}><Text style={styles.body}>Selected: {consent.area.name}, {consent.area.region}{!consent.area.active?' (inactive)':''}</Text>{button('Withdraw consent',()=>void revoke())}</View>}
 <ServiceLocationPicker key={resetKey} value={query} selected={selected} disabled={busy} allowMissing onChange={(name,area)=>{revision.current++;setQuery(name);setSelected(area);setOptIn(false);setItems([]);setNotice('');onLocationChange?.(name,!!area)}}/>
 {!providerId&&<SelectField label="Approximate search radius" value={radiusKm} options={[{value:'5',label:'Within 5 km'},{value:'10',label:'Within 10 km'},{value:'25',label:'Within 25 km'}]} onChange={v=>{revision.current++;setItems([]);setRadiusKm(v)}}/>}
 {!providerId&&<SelectField label="Show providers" value={mode} options={nearbyModes.map(m=>({...m}))} onChange={v=>{revision.current++;setItems([]);setNotice('');setMode(v as NearbyMode)}}/>}
 {providerId&&!!areaId&&<><Pressable disabled={busy} accessibilityRole="checkbox" accessibilityState={{checked:optIn}} onPress={()=>setOptIn(v=>!v)} style={[styles.chip,optIn&&styles.selected]}><Text style={styles.body}>{optIn?'☑':'☐'} Allow my approved profile to appear in approximate community searches.</Text></Pressable>{button('Save service-area consent',()=>void submit(),busy||!optIn||!loaded)}</>}
 {providerId&&<ServicePresencePanel key={consent?.area.id+':'+consent?.consentedAt} providerId={providerId} enabled={presenceEligible&&!!consent&&!consent.revokedAt&&consent.area.active}/>}
 {!!notice&&<Text accessibilityRole="alert" style={styles.body}>{notice}</Text>}
 {!providerId&&areaId&&<NearbyCommunityMap key={areaId+':'+category+':'+radiusKm+':'+mode} areaId={areaId} category={category} radiusKm={radiusKm} mode={mode}/>}
 {!providerId&&areaId&&<View style={{gap:8}}><View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:8}}><Text style={[styles.title,{flex:1}]}>Nearby providers</Text><Text style={styles.body}>Nearest community band first</Text></View>{items.map(p=><View key={p.id} style={[styles.section,{flexDirection:'row',flexWrap:stacked?'wrap':'nowrap',alignItems:'center',gap:8}]}><View style={{width:44}}><ServiceGlyph category={p.category}/></View><View style={{flex:1,minWidth:0}}><Text style={styles.title}>{p.displayName}</Text><Text style={styles.body}>{p.availability==='AVAILABLE'?'● Recently confirmed available':'Availability unconfirmed'}</Text><Text style={styles.body}>{p.community} · {communityDistanceLabel(p.distanceBandKm)??p.proximity.toLowerCase().replaceAll('_',' ')}{p.locationMode==='CURRENT_COMMUNITY'?' · Current community':''}</Text></View>{onQuote&&<Pressable accessibilityRole="button" accessibilityLabel={'Request quotation from '+p.displayName} onPress={()=>onQuote(p)} style={[styles.button,{minHeight:44,alignItems:'center'},stacked&&{width:'100%'}]}><Text style={styles.buttonText}>Request quote</Text></Pressable>}</View>)}</View>}
 </View>
}
const baseStyles=StyleSheet.create({card:{backgroundColor:'#fff',borderColor:'#d8e5e0',borderWidth:1,borderRadius:18,padding:12,gap:8},title:{fontSize:18,fontWeight:'800',color:'#16382f'},body:{fontSize:14,lineHeight:21,color:'#23473b'},section:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,padding:12,gap:8},chips:{flexDirection:'row',flexWrap:'wrap',gap:6},chip:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:10,padding:9},selected:{backgroundColor:'#d5f1e4',borderColor:'#146b50'},input:{borderWidth:1,borderColor:'#d8e5e0',borderRadius:12,minHeight:48,padding:12,color:'#16382f'},button:{backgroundColor:'#146b50',borderRadius:12,minHeight:46,padding:13,justifyContent:'center'},buttonText:{color:'#fff',fontSize:14,fontWeight:'700'}})
