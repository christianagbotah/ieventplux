import {textSlot} from '../lib/card-slots'
import {useCatalogueColumns} from '../ui/CatalogueGrid'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Native premium marketplace discovery; all seller data is from the live server. */
import {useCallback,useEffect,useRef,useState} from 'react'
import {ActivityIndicator,FlatList,Image,Pressable,RefreshControl,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native'
import {absoluteUrl,api,ApiClientError,type NativeMarketplaceStore} from '../api/client'
import {PremiumBackdrop,SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import {theme} from '../theme'
import {useSession} from '../store/session'
import {useNativeCart,countNativeCart} from '../lib/shop-cart'
import {MarketplaceActivity} from '../components/MarketplaceActivity'
import {CompactAction,CompactActionRow} from '../ui/CompactActions'
import type {MarketplaceScreenProps} from '../navigation'

export default function MarketplaceScreen({navigation}:MarketplaceScreenProps){
 const styles=useAdaptiveStyles(baseStyles)
  const columns=useCatalogueColumns()
  const {user}=useSession()
  const {cart,ready:cartReady}=useNativeCart(user?'user:'+user.id:'guest')
  const [stores,setStores]=useState<NativeMarketplaceStore[]>([])
  const [search,setSearch]=useState('')
  const [loading,setLoading]=useState(true)
  const [refreshing,setRefreshing]=useState(false)
  const [error,setError]=useState('')
  const revision=useRef(0)
  const load=useCallback(async(query:string)=>{
    const current=++revision.current
    setLoading(true)
    try{
      const result=await api.marketplace.stores(query)
      if(current!==revision.current)return
      setStores(result.stores);setError('')
    }catch(reason){
      if(current!==revision.current)return
      setError(reason instanceof ApiClientError?reason.message:'Cannot load stores right now.')
    }finally{if(current===revision.current){setLoading(false);setRefreshing(false)}}
  },[])
  const changeSearch=(value:string)=>{revision.current++;setSearch(value);setLoading(true);setError('')}
  useEffect(()=>{const timer=setTimeout(()=>void load(search.trim()),250);return()=>{clearTimeout(timer);revision.current++}},[load,search])
  const header=<View>
    <View style={styles.hero}>
      <View style={styles.marketIntro}><View style={{flex:1,minWidth:0}}><Text style={styles.heroTitle}>Marketplace</Text><Text style={styles.heroDescription}>Find independent stores and services.</Text></View><TileGlyph kind="store" size={38}/></View>
      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>⌕</Text>
        <TextInput style={styles.search} value={search} onChangeText={changeSearch} maxLength={90}
          placeholder="Search stores or categories" placeholderTextColor={styles.cartSub.color}
          accessibilityLabel="Search store names or categories" returnKeyType="search"/>
        {search.length>0&&<Pressable accessibilityRole="button" accessibilityLabel="Clear marketplace search" style={styles.find} onPress={()=>changeSearch('')}><Text style={styles.findText}>Clear</Text></Pressable>}
      </View>
    </View>
    <View style={styles.cartSummary}>
      <View style={styles.cartHeading}><TileGlyph kind="store" size={30}/><View style={{flex:1}}><Text style={styles.cardTitle}>My cart</Text><Text style={styles.cartSub}>{!cartReady?"Loading…":countNativeCart(cart)===0?"Your cart is empty.":countNativeCart(cart)+" items · "+Object.keys(cart).length+" stores"}</Text></View></View>
      {!cartReady||Object.keys(cart).length===0?null:Object.entries(cart).map(([slug,basket])=><Pressable key={slug} accessibilityRole="button" onPress={()=>navigation.navigate('MarketplaceStore',{slug,cart:true})} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:6}}><Text style={{flex:1,color:styles.cardTitle.color}}>{stores.find(store=>store.slug===slug)?.name??slug} · {Object.values(basket).reduce((n,q)=>n+q,0)} items</Text><Text style={{color:styles.cardFooterText.color,fontWeight:'700'}}>View cart ›</Text></Pressable>)}
    </View>
    {user?<MarketplaceActivity key={user.id} userId={user.id} requestsLabel="My purchase requests" onRequests={()=>navigation.navigate('PurchaseRequests')} onOpen={(_slug,id)=>navigation.navigate('PurchaseRequests',{id})}/>:null}
    <View style={styles.quickLinks}><CompactActionRow>
      <CompactAction label="Sell on iEventPlux" onPress={()=>navigation.navigate('SellerStudio')}/>
      <CompactAction label="Find local services" onPress={()=>navigation.navigate('Services')}/>
    </CompactActionRow></View>
    <View style={styles.advisory}><Text style={styles.advisoryIcon}>ⓘ</Text><Text style={styles.advisoryText}>Online checkout and delivery are not yet enabled.</Text></View>
    <SectionHeading title="Explore storefronts"
      subtitle={loading?'Finding published sellers…':`${stores.length} ${stores.length===1?'store':'stores'} in this view`}/>
    {loading?<ActivityIndicator color={theme.colors.primary} style={styles.loader}/>:null}
    {error?<View style={styles.errorBox}><Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" style={styles.tryAgain} onPress={()=>void load(search.trim())}><Text style={styles.tryAgainText}>Try again  ↗</Text></Pressable></View>:null}
  </View>
  return <FlatList key={columns} numColumns={columns} columnWrapperStyle={columns>1?styles.gridRow:undefined} style={styles.screen} contentContainerStyle={styles.content}
    data={stores} keyExtractor={item=>item.id} ListHeaderComponent={header}
    refreshControl={<RefreshControl refreshing={refreshing} tintColor={theme.colors.primary}
      onRefresh={()=>{setRefreshing(true);void load(search.trim())}}/>}
    ListEmptyComponent={!loading&&!error?<View style={styles.empty}>
      <TileGlyph kind="store" size={68}/>
      <Text style={styles.emptyTitle}>No matching storefronts yet</Text>
      <Text style={styles.emptyBody}>New independent sellers will appear here when they publish their stores.</Text>
      {search?<Pressable accessibilityRole="button" style={styles.clearSearch} onPress={()=>changeSearch('')}>
        <Text style={styles.clearText}>Clear search</Text>
      </Pressable>:null}
    </View>:null}
    renderItem={({item})=><View style={{width:columns===1?'100%':columns===2?'48.5%':columns===3?'32%':'24%',alignSelf:'stretch'}}><StoreCard item={item} onPress={()=>navigation.navigate('MarketplaceStore',{slug:item.slug})}/></View>}
  />
}
function StoreCard({item,onPress}:{item:NativeMarketplaceStore;onPress:()=>void}){
 const styles=useAdaptiveStyles(baseStyles),{fontScale}=useWindowDimensions()
  const cover=item.coverUrl?absoluteUrl(item.coverUrl):null
  const logo=item.logoUrl?absoluteUrl(item.logoUrl):null
  return <Pressable accessibilityRole="button" accessibilityLabel={'Explore '+item.name+' storefront'} onPress={onPress}
    style={({pressed})=>[styles.card,pressed&&{opacity:.82}]}>
    <View style={styles.banner}>
      <PremiumBackdrop mode="midnight"/>
      {cover?<Image source={{uri:cover}} style={styles.cover} resizeMode="cover" accessibilityLabel={item.name+' banner'}/>:null}

      <View style={styles.brandLogo}>
        {logo?<Image source={{uri:logo}} style={styles.logo} accessibilityLabel={item.name+' logo'}/>:<TileGlyph kind="store" size={34}/>}
      </View>
    </View>
    <View style={styles.body}>
      <View style={styles.titleRow}><View style={{flex:1}}><Text style={[styles.cardTitle,{height:textSlot(2,19,fontScale),lineHeight:19}]} numberOfLines={2} ellipsizeMode="tail">{item.name}</Text>
        <Text style={[styles.tagline,{height:textSlot(2,19,fontScale)}]} numberOfLines={2}>{item.tagline||" "}</Text></View>

      </View>
      <View style={styles.metaRow}><Text style={[styles.location,{height:textSlot(1,16,fontScale),lineHeight:16}]} numberOfLines={1}>{item.category||'Independent store'}</Text><Text style={[styles.cardFooterText,{height:textSlot(1,16,fontScale),lineHeight:16}]} numberOfLines={1}>{item.verificationState==='VERIFIED'?'✓ Verified':' '}</Text></View>
      <Text style={[styles.location,{height:textSlot(1,16,fontScale),lineHeight:16}]} numberOfLines={1}>{[item.city,item.country].filter(Boolean).length?'⌖  '+[item.city,item.country].filter(Boolean).join(', '):' '}</Text>
      <View style={styles.cardFooter}><Text style={styles.cardFooterText}>Visit storefront</Text><Text style={styles.cardFooterArrow}>→</Text></View>
    </View>
  </Pressable>
}
const baseStyles=StyleSheet.create({
  gridRow:{gap:8},
  screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24},
  hero:{backgroundColor:mobileDesign.white,borderWidth:1,borderColor:mobileDesign.border,borderRadius:16,overflow:'hidden',padding:12,marginBottom:8},marketIntro:{flexDirection:'row',alignItems:'center',gap:8},
  cartSummary:{padding:8,borderRadius:12,backgroundColor:'#fff',marginBottom:6,gap:2},cartHeading:{flexDirection:'row',alignItems:'center',gap:10},cartSub:{color:mobileDesign.inkMuted,fontSize:12,lineHeight:18},
  kickerRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  kicker:{fontSize:10,fontWeight:'900',letterSpacing:1.2,color:mobileDesign.emerald},kickerBadge:{fontSize:22,color:mobileDesign.emerald},
  heroTitle:{fontSize:21,fontWeight:'800',letterSpacing:-.3,lineHeight:24,color:mobileDesign.ink},
  heroAccent:{color:'#c6f6dd'},heroDescription:{color:mobileDesign.inkMuted,fontSize:13,lineHeight:18,marginTop:2,maxWidth:340},
  searchRow:{flexDirection:'row',alignItems:'center',gap:5,borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:mobileDesign.canvas,paddingHorizontal:10,marginTop:10,minHeight:44},
  searchIcon:{fontSize:20,color:mobileDesign.emerald},search:{flex:1,color:mobileDesign.ink,fontSize:13,minHeight:44},
  find:{backgroundColor:mobileDesign.emerald,alignItems:'center',justifyContent:'center',borderRadius:22,paddingHorizontal:12,minHeight:44},
  findText:{color:'#fff',fontSize:12,fontWeight:'900'},
  quickLinks:{backgroundColor:'#fff',borderRadius:10,marginBottom:4},advisory:{flexDirection:'row',gap:6,paddingHorizontal:4,paddingVertical:4,marginBottom:4,alignItems:'center'},
  advisoryIcon:{color:mobileDesign.emerald,fontWeight:'900',fontSize:17},
  advisoryText:{flex:1,color:'#3b655c',fontSize:11,lineHeight:18},loader:{margin:16},
  errorBox:{backgroundColor:'#fff4f0',borderRadius:13,padding:13,gap:9,marginBottom:12},error:{fontSize:12,color:theme.colors.danger},
  tryAgain:{alignSelf:'flex-start',minHeight:44,justifyContent:'center'},tryAgainText:{color:mobileDesign.emerald,fontWeight:'900'},
  empty:{alignItems:'center',backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:mobileDesign.border,gap:11},
  emptyTitle:{fontSize:18,fontWeight:'900',color:mobileDesign.ink,textAlign:'center'},
  emptyBody:{fontSize:12,lineHeight:20,color:mobileDesign.inkMuted,textAlign:'center'},
  clearSearch:{backgroundColor:mobileDesign.emerald,padding:13,paddingHorizontal:22,borderRadius:13,marginTop:6},clearText:{color:'#fff',fontWeight:'800'},
  card:{flex:1,backgroundColor:'#fff',borderRadius:16,borderColor:mobileDesign.border,borderWidth:1,overflow:'hidden',marginBottom:10,
    elevation:0,shadowColor:mobileDesign.shadow,shadowOpacity:0,shadowRadius:8,shadowOffset:{width:0,height:2}},
  banner:{height:94,backgroundColor:mobileDesign.forestDeep},cover:{position:'absolute',height:'100%',width:'100%',opacity:.88},
  bannerChip:{alignSelf:'flex-start',margin:15,backgroundColor:'#0e263ca6',paddingVertical:8,paddingHorizontal:11,borderRadius:10,borderWidth:1,borderColor:'#ffffff55'},
  bannerChipText:{fontSize:9,letterSpacing:.8,color:'#fff',fontWeight:'900'},
  brandLogo:{position:'absolute',bottom:6,left:8,height:38,width:38,borderRadius:12,backgroundColor:'#fff',borderWidth:3,borderColor:'#ffffffbb',overflow:'hidden',alignItems:'center',justifyContent:'center'},
  logo:{height:'100%',width:'100%'},body:{padding:10,flex:1},titleRow:{flexDirection:'row',gap:10,alignItems:'center'},
  cardTitle:{fontSize:14,color:mobileDesign.ink,fontWeight:'900',letterSpacing:-.55},
  tagline:{fontSize:12,color:mobileDesign.inkMuted,lineHeight:19,marginTop:5},
  arrowBox:{height:40,width:40,borderRadius:13,backgroundColor:mobileDesign.mintSoft,justifyContent:'center',alignItems:'center'},
  arrowText:{color:mobileDesign.emerald,fontSize:22,fontWeight:'800'},
  metaRow:{gap:2,marginTop:5},location:{fontSize:11,color:mobileDesign.inkMuted,marginTop:3},
  cardFooter:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:'auto',paddingTop:7,borderTopWidth:1,borderTopColor:mobileDesign.border},
  cardFooterText:{fontSize:12,fontWeight:'900',color:mobileDesign.emerald},cardFooterArrow:{fontSize:18,color:mobileDesign.emerald},
})
