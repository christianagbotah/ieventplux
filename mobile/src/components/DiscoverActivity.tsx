import {cataloguePrice} from '../lib/catalogue-price'
import {textSlot} from '../lib/card-slots'
import {ServiceGlyph} from './ServiceProviderCard'
import {useEffect,useState} from 'react'
import {Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import {api,ApiClientError,formatMinor,type NativeMarketplaceProduct,type NativeEventClip,type PublicServiceProvider,type PublicJob} from '../api/client'
import {SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {DiscoveryArtwork} from './DiscoveryArtwork'
import {trustedReelVideoUrl} from '../lib/reel-playback'
import type {DiscoverScreenProps} from '../navigation'
type Product={storeSlug:string;storeName:string;product:Pick<NativeMarketplaceProduct,'id'|'name'|'images'>&{variants:Pick<NativeMarketplaceProduct['variants'][number],'priceMinor'|'currency'|'active'>[]}}
export function useDiscoverActivity(refreshKey:number){
 const [jobs,setJobs]=useState<PublicJob[]>([]),[featured,setFeatured]=useState<PublicServiceProvider[]>([])
 const [products,setProducts]=useState<Product[]>([]),[services,setServices]=useState<PublicServiceProvider[]>([]),[clips,setClips]=useState<NativeEventClip[]>([])
 useEffect(()=>{let active=true
  void api.discovery.products().then(r=>{if(active)setProducts(r.items.slice(0,8))}).catch(async error=>{
   if(!(error instanceof ApiClientError)||error.status!==404){if(active)setProducts([]);return}
   // Compatibility with the previous server release only.
   const r=await api.marketplace.stores()
   // Bounded public requests, never render draft or archived owner catalogue items.
   const results=await Promise.allSettled(r.stores.filter(s=>s.productCount>0&&(!s.status||s.status==='ACTIVE')).slice(0,3).map(async s=>({store:s,detail:await api.marketplace.store(s.slug)})))
   const rows=results.flatMap(result=>result.status==='fulfilled'?result.value.detail.products.filter(p=>p.status==='ACTIVE').slice(0,3).map(product=>({storeSlug:result.value.store.slug,storeName:result.value.store.name,product})):[])
   if(active)setProducts(rows.slice(0,8))
  }).catch(()=>{if(active)setProducts([])})
  void api.serviceProviders.featured().then(r=>{if(active)setFeatured(r.items.slice(0,8))}).catch(()=>{if(active)setFeatured([])})
  void api.serviceProviders.discover('','').then(r=>{if(active)setServices(r.items.slice(0,8))}).catch(()=>{if(active)setServices([])})
  void api.discovery.jobs().then(r=>{if(active)setJobs(r.items.slice(0,8))}).catch(()=>{if(active)setJobs([])})
  void api.discovery.reels().then(r=>{if(active)setClips(r.clips.slice(0,8))}).catch(()=>{if(active)setClips([])})
  return()=>{active=false}
 },[refreshKey])
 return {products,services,clips,jobs,featured}
}
export function DiscoverActivity({navigation,products,services,clips,jobs,featured}:{navigation:DiscoverScreenProps['navigation'];products:Product[];services:PublicServiceProvider[];clips:NativeEventClip[];jobs:PublicJob[];featured:PublicServiceProvider[]}){
 const s=useAdaptiveStyles(base),{fontScale}=useWindowDimensions()
 const titleSlot={height:textSlot(2,18,fontScale)},metaSlot={height:textSlot(2,16,fontScale)},oneMeta={height:textSlot(1,16,fontScale)},footerSlot={height:textSlot(1,18,fontScale)}
 return <View style={s.sections}>
 {clips.length>0&&<View><SectionHeading title="Creator moments" action="Watch more" onAction={()=>navigation.navigate('Reels')}/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>{clips.map(c=><Pressable key={c.id} accessibilityRole="button" accessibilityLabel={'Explore '+c.event.title} onPress={()=>navigation.navigate('Reels')} style={s.reel}><DiscoveryArtwork uri={c.posterUrl} title={c.event.title} kind="spark" style={s.reelArt}/><View style={s.reelCopy}><Text style={s.reelType}>{trustedReelVideoUrl(c.url)?'▶ Video':'Event preview'}</Text><Text style={s.reelTitle} numberOfLines={2}>{c.event.title}</Text></View></Pressable>)}</ScrollView></View>}
 {products.length>0&&<View><SectionHeading title="Shop the marketplace" action="See all" onAction={()=>navigation.navigate('Marketplace')}/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>{products.map(({storeSlug,storeName,product:p})=>{const v=cataloguePrice(p.variants);return <Pressable key={storeSlug+':'+p.id} accessibilityRole="button" accessibilityLabel={'View product '+p.name} onPress={()=>navigation.navigate('MarketplaceStore',{slug:storeSlug,productId:p.id})} style={s.card}><DiscoveryArtwork uri={p.images[0]} title={p.name} kind="store" style={s.art}/><View style={s.copy}><Text style={[s.title,titleSlot]} numberOfLines={2} ellipsizeMode="tail">{p.name}</Text><Text style={[s.meta,oneMeta]} numberOfLines={1}>{storeName}</Text><Text style={[s.price,{height:textSlot(2,18,fontScale)}]} numberOfLines={2} accessibilityLabel={v?(v.from?"From ":"")+formatMinor(v.minor,v.currency):"View product"}>{v?(v.from?"From ":"")+formatMinor(v.minor,v.currency):"View product ›"}</Text></View></Pressable>})}</ScrollView></View>}
 {jobs.length>0&&<View><SectionHeading title="Jobs & opportunities" action="See all" onAction={()=>navigation.navigate('Jobs')}/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>{jobs.map(j=><Pressable key={j.id} accessibilityRole="button" onPress={()=>navigation.navigate('Jobs',{id:j.id})} style={[s.card,s.service]}><TileGlyph kind="organizer" size={36}/><Text style={[s.title,titleSlot]} numberOfLines={2} ellipsizeMode="tail">{j.title}</Text><Text style={[s.meta,metaSlot]} numberOfLines={2}>{j.org.name} · {j.city}</Text><Text style={[s.price,footerSlot]} numberOfLines={1}>View vacancy ›</Text></Pressable>)}</ScrollView></View>}
 {featured.length>0&&<View><SectionHeading title="Featured services" action="See all" onAction={()=>navigation.navigate('Services')}/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>{featured.map(p=><Pressable key={p.id} accessibilityRole="button" accessibilityLabel={'Featured: request quote from '+p.displayName} onPress={()=>navigation.navigate('ServiceEnquiries',{providerId:p.id,providerName:p.displayName})} style={[s.card,s.service]}><ServiceGlyph category={p.category}/><Text style={[s.title,oneMeta]} numberOfLines={1}>Featured</Text><Text style={[s.title,titleSlot]} numberOfLines={2} ellipsizeMode="tail">{p.displayName}</Text><Text style={[s.meta,metaSlot]} numberOfLines={2}>{p.category.replace(/_/g,' ')} · {p.community}</Text><Text style={[s.price,footerSlot]} numberOfLines={1}>Request quote ›</Text></Pressable>)}</ScrollView></View>}
 {services.length>0&&<View><SectionHeading title="Discover services" action="See all" onAction={()=>navigation.navigate('Services')}/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>{services.map(p=><Pressable key={p.id} accessibilityRole="button" accessibilityLabel={'Request quote from '+p.displayName} onPress={()=>navigation.navigate('ServiceEnquiries',{providerId:p.id,providerName:p.displayName})} style={[s.card,s.service]}><ServiceGlyph category={p.category}/><Text style={[s.title,titleSlot]} numberOfLines={2} ellipsizeMode="tail">{p.displayName}</Text><Text style={[s.meta,metaSlot]} numberOfLines={2}>{p.category.replace(/_/g,' ')} · {p.community}</Text><Text style={[s.price,footerSlot]} numberOfLines={1}>Request quote ›</Text></Pressable>)}</ScrollView></View>}
 </View>
}
const base=StyleSheet.create({sections:{gap:14,marginBottom:14},rail:{gap:8,paddingRight:8},card:{width:144,borderRadius:14,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,overflow:'hidden'},art:{height:88,width:'100%'},copy:{padding:8,gap:3,flex:1},title:{color:mobileDesign.ink,fontSize:13,lineHeight:18,fontWeight:'700'},meta:{color:mobileDesign.inkMuted,fontSize:11,lineHeight:16},price:{color:mobileDesign.emerald,fontWeight:'700',fontSize:12,lineHeight:18,marginTop:'auto'},service:{padding:10,gap:6,minHeight:128},reel:{width:124,height:168,borderRadius:14,overflow:'hidden',backgroundColor:mobileDesign.forest},reelArt:{...StyleSheet.absoluteFillObject},reelCopy:{position:'absolute',bottom:0,left:0,right:0,padding:8,backgroundColor:'rgba(8,24,33,.78)'},reelType:{fontSize:10,color:'#c6f6dd',fontWeight:'700'},reelTitle:{color:'#fff',fontSize:13,fontWeight:'700'}})
