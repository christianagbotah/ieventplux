import {cataloguePrice} from '../lib/catalogue-price'
import {DiscoveryArtwork} from '../components/DiscoveryArtwork'
import {textSlot} from '../lib/card-slots'
import {useCatalogueColumns} from '../ui/CatalogueGrid'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Native premium marketplace discovery; all seller data is from the live server. */
import {useCallback,useEffect,useRef,useState} from 'react'
import {ActivityIndicator,FlatList,Image,Pressable,RefreshControl,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native'
import {absoluteUrl,api,ApiClientError,formatMinor,type NativeMarketplaceCatalogueItem,type NativeMarketplaceStore} from '../api/client'
import {PremiumBackdrop,SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import {theme} from '../theme'
import {useSession} from '../store/session'
import {useNativeCart,countNativeCart} from '../lib/shop-cart'
import {nativeCartScope} from '../lib/cart-state'
import {MarketplaceActivity} from '../components/MarketplaceActivity'
import {CompactAction,CompactActionRow} from '../ui/CompactActions'
import type {MarketplaceScreenProps} from '../navigation'

type ShopMode='products'|'stores'

export default function MarketplaceScreen({navigation}:MarketplaceScreenProps){
  const styles=useAdaptiveStyles(baseStyles)
  const columns=useCatalogueColumns()
  const {user,status:sessionStatus}=useSession()
  const {cart,ready:cartReady,error:cartError,retry:retryCart}=useNativeCart(nativeCartScope(sessionStatus,user?.id))
  const [mode,setMode]=useState<ShopMode>('products')
  const [stores,setStores]=useState<NativeMarketplaceStore[]>([])
  const [products,setProducts]=useState<NativeMarketplaceCatalogueItem[]>([])
  const [search,setSearch]=useState('')
  const [cartExpanded,setCartExpanded]=useState(false)
  useEffect(()=>setCartExpanded(false),[user?.id])
  const [loading,setLoading]=useState(true)
  const [paging,setPaging]=useState(false)
  const [refreshing,setRefreshing]=useState(false)
  const [error,setError]=useState('')
  const [pageError,setPageError]=useState('')
  const [nextCursor,setNextCursor]=useState<string|null>(null)
  const revision=useRef(0)
  const pending=useRef(false)

  const load=useCallback(async(view:ShopMode,query:string,cursor:string|null=null)=>{
    if(cursor&&pending.current)return
    const current=++revision.current
    pending.current=true
    if(cursor){setPaging(true);setPageError('')}
    else{setLoading(true);setPaging(false);setError('');setPageError('');setNextCursor(null)}
    try{
      if(view==='products'){
        const result=await api.marketplace.catalogue(query,cursor)
        if(current!==revision.current)return
        setProducts(previous=>{
          const byId=new Map((cursor?previous:[]).map(item=>[item.product.id,item]))
          for(const item of result.items)byId.set(item.product.id,item)
          return [...byId.values()]
        })
        setNextCursor(result.nextCursor===cursor?null:result.nextCursor)
      }else{
        const result=await api.marketplace.stores(query)
        if(current===revision.current)setStores(result.stores)
      }
    }catch(reason){
      if(current!==revision.current)return
      const message=reason instanceof ApiClientError&&reason.status!==404?reason.message:view==='products'?'Cannot load products right now. You can still browse storefronts.':'Cannot load storefronts right now.'
      if(cursor)setPageError(message);else setError(message)
    }finally{
      if(current===revision.current){
        pending.current=false;setLoading(false);setRefreshing(false);setPaging(false)
      }
    }
  },[])
  const resetResults=()=>{
    revision.current++;pending.current=false
    setProducts([]);setStores([]);setNextCursor(null);setLoading(true)
    setPaging(false);setRefreshing(false);setError('');setPageError('')
  }
  const changeSearch=(value:string)=>{
    if(value!==search){resetResults();setSearch(value)}
  }
  const changeMode=(value:ShopMode)=>{
    if(value!==mode){resetResults();setSearch('');setMode(value)}
  }
  useEffect(()=>{
    const timer=setTimeout(()=>void load(mode,search.trim()),250)
    return()=>{clearTimeout(timer);revision.current++}
  },[load,mode,search])
  const productMode=mode==='products'
  const results=productMode?products:stores
  const storeCarts=Object.entries(cart)
  const cartCount=countNativeCart(cart)
  const openCart=()=>{
    const [firstCart]=storeCarts
    if(firstCart&&storeCarts.length===1)navigation.navigate('MarketplaceStore',{slug:firstCart[0],cart:true,productId:undefined})
    else if(storeCarts.length>1)setCartExpanded(value=>!value)
  }
  const header=<View>
    <View style={styles.hero}>
      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>⌕</Text>
        <TextInput style={styles.search} value={search} onChangeText={changeSearch} maxLength={90}
          placeholder={productMode?'Search products or sellers':'Search stores or categories'} placeholderTextColor={styles.cartSub.color}
          accessibilityLabel={productMode?'Search marketplace products':'Search store names or categories'} returnKeyType="search"/>
        {search.length>0&&<Pressable accessibilityRole="button" accessibilityLabel="Clear marketplace search" style={styles.find} onPress={()=>changeSearch('')}><Text style={styles.findText}>Clear</Text></Pressable>}
      </View>
      <View style={styles.modeRow}>
        <Pressable accessibilityRole="tab" accessibilityLabel="Browse products" accessibilityState={{selected:productMode}}
          style={[styles.modeButton,productMode&&styles.modeSelected]} onPress={()=>changeMode('products')}>
          <Text style={productMode?styles.modeSelectedText:styles.modeText}>Products</Text>
        </Pressable>
        <Pressable accessibilityRole="tab" accessibilityLabel="Browse storefronts" accessibilityState={{selected:!productMode}}
          style={[styles.modeButton,!productMode&&styles.modeSelected]} onPress={()=>changeMode('stores')}>
          <Text style={!productMode?styles.modeSelectedText:styles.modeText}>Storefronts</Text>
        </Pressable>
      </View>
    </View>
    <View style={styles.cartSummary}>
      <View style={styles.commerceLinks}>
        {cartReady&&cartCount>0?<Pressable accessibilityRole="button" accessibilityLabel={"My cart, "+cartCount+" "+(cartCount===1?"item":"items")}
          accessibilityState={{expanded:storeCarts.length>1?cartExpanded:undefined}} onPress={openCart} style={styles.commerceLink}>
          <Text style={styles.cardFooterText}>{`My cart · ${cartCount} ${cartCount===1?'item':'items'} ›`}</Text>
        </Pressable>:<Text style={styles.cartState}>{cartReady?'My cart · Empty':'My cart · Loading…'}</Text>}
        {user?<Pressable accessibilityRole="button" accessibilityLabel="My purchase requests" onPress={()=>navigation.navigate('PurchaseRequests')} style={styles.commerceLink}>
          <Text style={styles.cardFooterText}>Purchase requests ›</Text>
        </Pressable>:null}
      </View>
      {cartReady&&cartExpanded&&storeCarts.length>1?storeCarts.map(([slug,basket])=><Pressable key={slug} accessibilityRole="button" onPress={()=>navigation.navigate('MarketplaceStore',{slug,cart:true,productId:undefined})} style={styles.cartLink}>
        <Text style={{flex:1,color:styles.cardTitle.color}}>{stores.find(store=>store.slug===slug)?.name??products.find(item=>item.storeSlug===slug)?.storeName??slug} · {Object.values(basket).reduce((n,q)=>n+q,0)} items</Text>
        <Text style={styles.cardFooterText}>View cart ›</Text>
      </Pressable>):null}
    </View>
    {cartError?<View style={styles.errorBox}><Text accessibilityRole="alert" style={styles.error}>{cartError}</Text><Pressable accessibilityRole="button" style={styles.tryAgain} onPress={()=>void retryCart()}><Text style={styles.tryAgainText}>Retry saved cart</Text></Pressable></View>:null}
    {!productMode?<View style={styles.quickLinks}><CompactActionRow>
      <CompactAction label="Sell on iEventPlux" onPress={()=>navigation.navigate('SellerStudio')}/>
      <CompactAction label="Find local services" onPress={()=>navigation.navigate('Services')}/>
    </CompactActionRow></View>:null}
    <View style={styles.advisory}><Text style={styles.advisoryIcon}>ⓘ</Text><Text style={styles.advisoryText}>Online checkout and delivery are not yet enabled.</Text></View>
    {productMode?<View style={styles.productSectionHeading}>
      <Text accessibilityRole="header" style={styles.productSectionTitle}>Browse products</Text>
      <Text accessibilityLiveRegion="polite" style={styles.cartSub}>{loading?'Finding products…':nextCursor?`${results.length} products loaded`:`${results.length} ${results.length===1?'product':'products'}`}</Text>
    </View>:<SectionHeading title="Explore storefronts"
      subtitle={loading?'Finding published sellers…':`${results.length} ${results.length===1?'store':'stores'} in this view`}/>}
    {loading?<ActivityIndicator color={theme.colors.primary} style={styles.loader}/>:null}
    {error?<View style={styles.errorBox}><Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" style={styles.tryAgain} onPress={()=>void load(mode,search.trim())}><Text style={styles.tryAgainText}>Try again  ↗</Text></Pressable></View>:null}
  </View>
  const footer=<View>
    {productMode&&nextCursor?<View style={styles.more}>
      {pageError?<Text accessibilityRole="alert" style={styles.error}>{pageError}</Text>:null}
      <Pressable accessibilityRole="button" accessibilityState={{disabled:paging,busy:paging}} disabled={paging} style={styles.tryAgain}
        onPress={()=>void load(mode,search.trim(),nextCursor)}><Text style={styles.tryAgainText}>{paging?'Loading products…':pageError?'Retry loading products':'Load more products'}</Text></Pressable>
    </View>:null}
    {productMode?<View style={styles.quickLinks}><CompactActionRow>
      <CompactAction label="Sell on iEventPlux" onPress={()=>navigation.navigate('SellerStudio')}/>
      <CompactAction label="Find local services" onPress={()=>navigation.navigate('Services')}/>
    </CompactActionRow></View>:null}
    {user?<MarketplaceActivity key={user.id} userId={user.id} requestsLabel="My purchase requests" onRequests={()=>navigation.navigate('PurchaseRequests')} onOpen={(_slug,id)=>navigation.navigate('PurchaseRequests',{id})}/>:null}
  </View>
  return <FlatList<NativeMarketplaceCatalogueItem|NativeMarketplaceStore> key={columns} numColumns={columns} columnWrapperStyle={columns>1?styles.gridRow:undefined} style={styles.screen} contentContainerStyle={styles.content}
    data={results} keyExtractor={item=>'product' in item?'product:'+item.product.id:'store:'+item.id} ListHeaderComponent={header} ListFooterComponent={footer}
    keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={refreshing} tintColor={theme.colors.primary}
      onRefresh={()=>{setRefreshing(true);void load(mode,search.trim())}}/>}
    ListEmptyComponent={!loading&&!error?<View style={styles.empty}>
      <TileGlyph kind="store" size={58}/>
      <Text style={styles.emptyTitle}>{productMode?'No matching products':'No matching storefronts yet'}</Text>
      <Text style={styles.emptyBody}>{productMode?(search?'Try another product, category or seller name.':'Published products will appear here.'):'New independent sellers will appear here when they publish their stores.'}</Text>
      {search?<Pressable accessibilityRole="button" style={styles.clearSearch} onPress={()=>changeSearch('')}>
        <Text style={styles.clearText}>Clear search</Text>
      </Pressable>:null}
    </View>:null}
    renderItem={({item})=><View style={{width:columns===1?'100%':columns===2?'48.5%':columns===3?'32%':'24%',alignSelf:'stretch'}}>
      {'product' in item?<ProductCard item={item} onPress={()=>navigation.navigate('MarketplaceStore',{slug:item.storeSlug,productId:item.product.id,cart:false})}/>:
        <StoreCard item={item} onPress={()=>navigation.navigate('MarketplaceStore',{slug:item.slug,productId:undefined,cart:false})}/>}
    </View>}
  />
}
function ProductCard({item,onPress}:{item:NativeMarketplaceCatalogueItem;onPress:()=>void}){
  const styles=useAdaptiveStyles(baseStyles),{fontScale}=useWindowDimensions()
  const range=cataloguePrice(item.product.variants)
  const price=range?(range.from?'From ':'')+formatMinor(range.minor,range.currency):null
  return <Pressable accessibilityRole="button" accessibilityLabel={'View product '+item.product.name}
    accessibilityHint={(price?price+' from '+item.storeName:item.storeName)+'. Open product details. Adding to your cart is a separate action.'} onPress={onPress}
    style={({pressed})=>[styles.productCard,pressed&&{opacity:.82}]}>
    <DiscoveryArtwork uri={item.product.images[0]} title={item.product.name} kind="store" style={styles.productImage} resizeMode="contain" neutralSurface/>
    <View style={styles.productCopy}>
      <Text style={[styles.productPrice,{minHeight:textSlot(2,18,fontScale)}]} numberOfLines={2}>{price??'See product'}</Text>
      <Text style={[styles.productTitle,{minHeight:textSlot(2,19,fontScale),lineHeight:19}]} numberOfLines={2} ellipsizeMode="tail">{item.product.name}</Text>
      <Text style={styles.cartSub} numberOfLines={1}>{item.storeName}</Text>
      <View style={styles.productAction}><Text style={styles.productActionText}>View product ›</Text></View>
    </View>
  </Pressable>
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
  modeRow:{flexDirection:'row',gap:16,marginTop:2,flexWrap:'wrap'},
  modeButton:{flexGrow:1,paddingHorizontal:4,minHeight:44,borderBottomWidth:2,borderBottomColor:'transparent',alignItems:'center',justifyContent:'center'},
  modeSelected:{borderBottomColor:mobileDesign.emerald},
  modeText:{color:mobileDesign.inkMuted,fontSize:13,fontWeight:'500'},
  modeSelectedText:{color:mobileDesign.emerald,fontSize:13,fontWeight:'600'},
  more:{alignItems:'center',paddingVertical:4},
  productSectionHeading:{flexDirection:'row',flexWrap:'wrap',alignItems:'baseline',justifyContent:'space-between',gap:4,paddingBottom:3},
  productSectionTitle:{color:mobileDesign.ink,fontSize:17,lineHeight:23,fontWeight:'600'},
  cartState:{color:mobileDesign.inkMuted,fontSize:12,lineHeight:18,paddingVertical:4,paddingHorizontal:6,alignSelf:'center'},
  productCard:{flex:1,marginBottom:8,backgroundColor:mobileDesign.white,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,overflow:'hidden'},
  productImage:{width:'100%',aspectRatio:1,borderRadius:10,backgroundColor:mobileDesign.white},
  productCopy:{paddingHorizontal:8,paddingTop:6,paddingBottom:8,gap:1,flex:1},
  productAction:{marginTop:'auto',paddingTop:4,alignItems:'flex-start'},
  productActionText:{fontSize:12,lineHeight:18,color:mobileDesign.emerald,fontWeight:'500'},
  productPrice:{color:mobileDesign.ink,fontSize:14,fontWeight:'600',lineHeight:18},
  productTitle:{color:mobileDesign.ink,fontSize:13,fontWeight:'500'},
  screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24},
  hero:{marginBottom:2},
  cartSummary:{paddingHorizontal:4,borderRadius:10,marginBottom:0},commerceLinks:{flexDirection:'row',flexWrap:'wrap',gap:8},commerceLink:{minHeight:44,justifyContent:'center',paddingHorizontal:6},cartLink:{minHeight:44,flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:6},cartSub:{color:mobileDesign.inkMuted,fontSize:12,lineHeight:18},
  searchRow:{flexDirection:'row',alignItems:'center',gap:5,borderRadius:12,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:mobileDesign.white,paddingHorizontal:10,minHeight:44},
  searchIcon:{fontSize:20,color:mobileDesign.inkMuted},search:{flex:1,color:mobileDesign.ink,fontSize:13,minHeight:44},
  find:{backgroundColor:mobileDesign.emerald,alignItems:'center',justifyContent:'center',borderRadius:22,paddingHorizontal:12,minHeight:44},
  findText:{color:'#fff',fontSize:12,fontWeight:'600'},
  quickLinks:{backgroundColor:'#fff',borderRadius:10,marginBottom:4},advisory:{flexDirection:'row',gap:6,paddingHorizontal:4,paddingVertical:2,marginBottom:2,alignItems:'center'},
  advisoryIcon:{color:mobileDesign.inkMuted,fontWeight:'500',fontSize:15},
  advisoryText:{flex:1,color:mobileDesign.inkMuted,fontSize:12,lineHeight:18},loader:{margin:16},
  errorBox:{backgroundColor:'#fff4f0',borderRadius:13,padding:13,gap:9,marginBottom:12},error:{fontSize:12,color:theme.colors.danger},
  tryAgain:{alignSelf:'flex-start',minHeight:44,justifyContent:'center'},tryAgainText:{color:mobileDesign.emerald,fontWeight:'900'},
  empty:{alignItems:'center',backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:mobileDesign.border,gap:11},
  emptyTitle:{fontSize:18,fontWeight:'900',color:mobileDesign.ink,textAlign:'center'},
  emptyBody:{fontSize:12,lineHeight:20,color:mobileDesign.inkMuted,textAlign:'center'},
  clearSearch:{backgroundColor:mobileDesign.emerald,padding:13,paddingHorizontal:22,borderRadius:13,marginTop:6},clearText:{color:'#fff',fontWeight:'800'},
  card:{flex:1,backgroundColor:mobileDesign.white,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,overflow:'hidden',marginBottom:8},
  banner:{height:94,backgroundColor:mobileDesign.forestDeep},cover:{position:'absolute',height:'100%',width:'100%',opacity:.88},
  bannerChip:{alignSelf:'flex-start',margin:15,backgroundColor:'#0e263ca6',paddingVertical:8,paddingHorizontal:11,borderRadius:10,borderWidth:1,borderColor:'#ffffff55'},
  bannerChipText:{fontSize:9,letterSpacing:.8,color:'#fff',fontWeight:'900'},
  brandLogo:{position:'absolute',bottom:6,left:8,height:38,width:38,borderRadius:12,backgroundColor:'#fff',borderWidth:3,borderColor:'#ffffffbb',overflow:'hidden',alignItems:'center',justifyContent:'center'},
  logo:{height:'100%',width:'100%'},body:{padding:10,flex:1},titleRow:{flexDirection:'row',gap:10,alignItems:'center'},
  cardTitle:{fontSize:14,color:mobileDesign.ink,fontWeight:'600',letterSpacing:-.1},
  tagline:{fontSize:12,color:mobileDesign.inkMuted,lineHeight:19,marginTop:5},
  arrowBox:{height:40,width:40,borderRadius:13,backgroundColor:mobileDesign.mintSoft,justifyContent:'center',alignItems:'center'},
  arrowText:{color:mobileDesign.emerald,fontSize:22,fontWeight:'800'},
  metaRow:{gap:2,marginTop:5},location:{fontSize:11,color:mobileDesign.inkMuted,marginTop:3},
  cardFooter:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:'auto',paddingTop:7,borderTopWidth:1,borderTopColor:mobileDesign.border},
  cardFooterText:{fontSize:12,fontWeight:'600',color:mobileDesign.emerald},cardFooterArrow:{fontSize:18,color:mobileDesign.emerald},
})
