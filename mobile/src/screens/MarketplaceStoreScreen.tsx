import {cataloguePrice} from '../lib/catalogue-price'
import {textSlot} from '../lib/card-slots'
import {CatalogueGrid,CatalogueCell} from '../ui/CatalogueGrid'
import {DiscoveryArtwork} from '../components/DiscoveryArtwork'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/** Real seller catalogue; no checkout until certified provider settlement. */
import {useCallback,useEffect,useRef,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {SafeAreaView} from 'react-native-safe-area-context'
import * as Crypto from 'expo-crypto'
import {ActionDialog,type ActionPrompt} from '../components/ActionDialog'
import {StudioField,StudioFeedback} from '../ui/StudioForm'
import {pickNativeImage} from '../lib/native-image-picker'
import {sellerStockDelta} from '../lib/seller-creation-policy'
import {ActivityIndicator,Image,Modal,TextInput,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from 'react-native'
import {absoluteUrl,api,ApiClientError,formatMinor,type NativeStoreDetail,type NativeMarketplaceProduct,type NativeMarketplaceQuote} from '../api/client'
import {marketplaceBasketSelection,canAddBasketUnit} from '../lib/marketplace-basket'
import {useNativeBasket,useNativeCart,countNativeCart} from '../lib/shop-cart'
import {ProductGallery} from '../components/ProductGallery'
import {NativeProductModel} from '../components/NativeProductModel'
import {productSpecifications} from '../lib/product-detail'
import {nativeCartScope} from '../lib/cart-state'
import {purchaseRequestBody,purchaseRequestFingerprint} from '../lib/marketplace-requests'
import {theme} from '../theme'
import {useSession} from '../store/session'
import {MarketplaceRequests} from '../components/MarketplaceRequests'
import {SellerToolsPanel} from '../components/SellerToolsPanel'
import {LabelPill,PremiumBackdrop,PremiumButton,SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import type {MarketplaceStoreScreenProps} from '../navigation'

export default function MarketplaceStoreScreen({route,navigation}:MarketplaceStoreScreenProps){
 const styles=useAdaptiveStyles(baseStyles)
 const {width:viewportWidth}=useWindowDimensions()
  const {slug}=route.params
  const [focusedProduct,setFocusedProduct]=useState(route.params.productId)
  const [catalogueQuery,setCatalogueQuery]=useState(''),[catalogueCategory,setCatalogueCategory]=useState('')
  useEffect(()=>{setCatalogueQuery('');setCatalogueCategory('')},[slug])
  useEffect(()=>setFocusedProduct(route.params.productId),[slug,route.params.productId])
  const {user,status:sessionStatus}=useSession()
  const [detail,setDetail]=useState<NativeStoreDetail|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [priceVariant,setPriceVariant]=useState<NativeMarketplaceProduct['variants'][number]|null>(null)
  const [priceText,setPriceText]=useState('')
  const [priceBusy,setPriceBusy]=useState(false)
  const [priceError,setPriceError]=useState('')
  const [stockVariant,setStockVariant]=useState<NativeMarketplaceProduct['variants'][number]|null>(null)
  const [stockDelta,setStockDelta]=useState(''),[stockReason,setStockReason]=useState(''),[stockError,setStockError]=useState('')
  const [manageBusy,setManageBusy]=useState(false),[manageError,setManageError]=useState(''),[manageNotice,setManageNotice]=useState('')
  const [prompt,setPrompt]=useState<ActionPrompt|null>(null)
  const stockKey=useRef(''),manageLock=useRef(false),scrollRef=useRef<ScrollView>(null)
  const scope=nativeCartScope(sessionStatus,user?.id)
  const [basket,setBasket,cartReady]=useNativeBasket(scope,slug)
  const {cart:allCarts,error:cartError,retry:retryCart}=useNativeCart(scope)
  const allCartCount=countNativeCart(allCarts)
  const otherCarts=Object.entries(allCarts).filter(([key])=>key!==slug)
  const [cartOpen,setCartOpen]=useState(!!route.params.cart)
  const [cartNotice,setCartNotice]=useState('')
  const [submitted,setSubmitted]=useState('')
  const [submitting,setSubmitting]=useState(false)
  const submitLock=useRef(false)
  const retries=useRef(new Map<string,string>())
  const activeScope=useRef(scope+':'+slug);activeScope.current=scope+':'+slug
  useEffect(()=>{setCartOpen(!!route.params.cart);setCartNotice('');setSubmitted('');setSubmitting(false);submitLock.current=false;retries.current.clear()},[scope,slug,route.params.cart])
  const [quote,setQuote]=useState<NativeMarketplaceQuote|null>(null)
  const [quoteLoading,setQuoteLoading]=useState(false)
  const [quoteError,setQuoteError]=useState('')
  const quoteEpoch=useRef(0)
  const catalogueEpoch=useRef(0)
  const selected=marketplaceBasketSelection(basket)
  const cartCount=selected.reduce((sum,line)=>sum+line.quantity,0)
  const estimate=selected.reduce((sum,line)=>sum+(detail?.products.flatMap(p=>p.variants).find(v=>v.id===line.variantId)?.priceMinor??0)*line.quantity,0)
  const selectionKey=JSON.stringify(selected)
  useEffect(()=>{quoteEpoch.current++;setQuote(null);setQuoteError('');setQuoteLoading(false)},[scope,slug,selectionKey])
  const checkoutLocked=submitting||quoteLoading||loading||!cartReady||detail?.store.slug!==slug
  const unavailableLines=selected.filter(line=>!detail?.products.some(p=>p.variants.some(v=>v.id===line.variantId&&v.available>=line.quantity)))
  const changeQuantity=(variantId:string,next:number,available:number)=>{
    if(!Number.isSafeInteger(next)||next<0||next>20||checkoutLocked||((basket[variantId]??0)<next&&next>available))return
    setBasket(previous=>{if(next>(previous[variantId]??0)&&!canAddBasketUnit(previous,variantId,available))return previous;const out={...previous};if(next===0)delete out[variantId];else out[variantId]=next;return out})
    quoteEpoch.current++;setQuote(null);setQuoteError('')
  }
  const addToCart=(variant:NativeMarketplaceProduct['variants'][number])=>{
    if(checkoutLocked||!variant.active||!canAddBasketUnit(basket,variant.id,variant.available))return
    if(!setBasket(prev=>canAddBasketUnit(prev,variant.id,variant.available)?{...prev,[variant.id]:(prev[variant.id]??0)+1}:prev)){setCartNotice('Cart not updated. Check available basket capacity and retry.');return}
    const item=detail?.products.find(p=>p.variants.some(v=>v.id===variant.id))
    setCartNotice('Added to cart: '+(item?.name??variant.title));setSubmitted('')
    quoteEpoch.current++;setQuote(null);setQuoteError('')
  }
  const reviewBasket=async()=>{
    if(!selected.length||unavailableLines.length||checkoutLocked)return
    const request=++quoteEpoch.current
    setQuoteLoading(true);setQuoteError('');setQuote(null)
    try{
      const result=await api.marketplace.quote(slug,selected)
      if(result.checkoutEnabled!==false||result.inventoryReserved!==false)throw new Error('Basket review was not safe.')
      if(request===quoteEpoch.current)setQuote(result)
    }catch(cause){if(request===quoteEpoch.current)setQuoteError(cause instanceof ApiClientError?cause.message:cause instanceof Error?cause.message:'Could not check the basket. Please refresh.')}
    finally{if(request===quoteEpoch.current)setQuoteLoading(false)}
  }
  async function submitCheckout(){
    if(!user||!quote||checkoutLocked||submitLock.current||!selected.length)return
    if(JSON.stringify(quote.items.map(i=>({variantId:i.variantId,quantity:i.quantity})).sort((a,b)=>a.variantId.localeCompare(b.variantId)))!==selectionKey)return
    const identity=scope+':'+slug
    submitLock.current=true;setSubmitting(true);setQuoteError('')
    const fingerprint=purchaseRequestFingerprint(quote)
    if(!retries.current.has(fingerprint))retries.current.set(fingerprint,Crypto.randomUUID())
    try{
      const result=await api.marketplace.createPurchaseRequest(slug,purchaseRequestBody(quote,retries.current.get(fingerprint)!),user.id)
      if(result.checkoutEnabled!==false||result.inventoryReserved!==false)throw new Error('Unexpected purchase request response.')
      if(activeScope.current!==identity)return
      setBasket(prev=>{const next={...prev};for(const item of quote.items){if((next[item.variantId]??0)<=item.quantity)delete next[item.variantId];else next[item.variantId]=(next[item.variantId]??0)-item.quantity}return next})
      if(activeScope.current!==identity)return
      retries.current.delete(fingerprint);setQuote(null);setSubmitted(result.request.id);setCartNotice('')
    }catch(e){if(activeScope.current===identity)setQuoteError(e instanceof Error?e.message:'Could not submit request. Please retry.')}
    finally{if(activeScope.current===identity){submitLock.current=false;setSubmitting(false)}}
  }
  const load=useCallback(async()=>{
    const request=++catalogueEpoch.current
    quoteEpoch.current++;setQuote(null);setQuoteError('');setQuoteLoading(false)
    setLoading(true)
    try{
      const result=await api.marketplace.store(slug)
      if(request===catalogueEpoch.current){setDetail(result);setError('')}
    }catch(cause){if(request===catalogueEpoch.current){setDetail(null);setError(cause instanceof ApiClientError?cause.message:'Cannot load storefront.')}}
    finally{if(request===catalogueEpoch.current)setLoading(false)}
  },[slug,user?.id])
  useFocusEffect(useCallback(()=>{setDetail(null);setQuote(null);setQuoteError('');setManageError('');setPrompt(null);setStockVariant(null);setPriceVariant(null);void load();return()=>{quoteEpoch.current++;catalogueEpoch.current++}},[load]))
  async function savePrice(){
    if(!priceVariant||priceBusy)return
    const match=/^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(priceText.trim())
    if(!match){setPriceError('Enter a positive price with up to two decimal places.');return}
    const minor=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'))
    if(minor<1||minor>100_000_000){setPriceError('Price is out of range.');return}
    setPriceBusy(true);setPriceError('')
    try{
      await api.marketplace.changePrice(priceVariant.id,minor,priceVariant.priceMinor)
      setPriceVariant(null);setManageError('');setManageNotice('The new price has been saved.');await load()
    }catch(e){const message=e instanceof Error?e.message:'Could not update price.';setPriceError(message)}
    finally{setPriceBusy(false)}
  }
  function askManage(title:string,description:string,fn:()=>Promise<unknown>,message:string){
    if(manageLock.current)return
    setPrompt({title,description,confirmLabel:'Confirm',onConfirm:()=>void runManage(fn,message)})
  }
  async function runManage(fn:()=>Promise<unknown>,message:string){
    if(manageLock.current)return;manageLock.current=true;setManageBusy(true);setManageError('');setManageNotice('')
    try{await fn();setManageNotice(message);await load()}
    catch(e){setManageError(e instanceof Error?e.message:'Could not save change.');}
    finally{manageLock.current=false;setManageBusy(false);setPrompt(null)}
  }
  async function updateBranding(purpose:'logo'|'cover'){
    if(manageLock.current)return;manageLock.current=true;setManageBusy(true);setManageError('');setManageNotice('')
    try{const body=await pickNativeImage();if(!body)return;body.append('purpose',purpose);await api.marketplace.uploadImage(slug,body);setManageNotice('Store branding saved.');await load()}catch(e){setManageError(e instanceof Error?e.message:'Unable to upload image.');}finally{manageLock.current=false;setManageBusy(false)}
  }
  function openStock(v:NativeMarketplaceProduct['variants'][number]){setStockVariant(v);setStockDelta('');setStockReason('');setStockError('');stockKey.current=Crypto.randomUUID()}
  async function saveStock(){
    if(!stockVariant||manageLock.current)return;const delta=sellerStockDelta(stockDelta)
    if(delta===null||stockReason.trim().length<4){setStockError('Enter a nonzero whole quantity and a meaningful reason (at least four characters).');return}
    manageLock.current=true;setManageBusy(true);setStockError('')
    try{await api.marketplace.adjustStock(stockVariant.id,{delta,reason:stockReason.trim(),requestKey:stockKey.current});setStockVariant(null);setManageNotice('Stock movement recorded.');await load()}
    catch(e){setStockError(e instanceof Error?e.message:'Could not adjust stock. Refresh before retrying.')}
    finally{manageLock.current=false;setManageBusy(false)}
  }
  const store=detail?.store
  const categories=Array.from(new Set((detail?.products??[]).filter(p=>p.status==='ACTIVE').map(p=>p.category).filter(Boolean))).sort()
  const query=catalogueQuery.trim().toLocaleLowerCase()
  const shownProducts=detail?.products.filter(p=>focusedProduct?p.id===focusedProduct&&p.status==='ACTIVE':detail.canManage||p.status==='ACTIVE'&&(!catalogueCategory||p.category===catalogueCategory)&&(!query||[p.name,p.category,p.shortDesc].some(v=>v?.toLocaleLowerCase().includes(query))))??[]
  const cover=store?.coverUrl?absoluteUrl(store.coverUrl):null
  const logo=store?.logoUrl?absoluteUrl(store.logoUrl):null
  return <><ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    {loading&&!detail?<ActivityIndicator size="large" color={theme.colors.primary} style={styles.loader}/>:null}
    {error?<View style={styles.errorBox}><Text style={styles.error} accessibilityRole="alert">{error}</Text>
      <Pressable accessibilityRole="button" onPress={()=>void load()} style={styles.retry}><Text style={styles.retryText}>Try again  ↗</Text></Pressable></View>:null}
    {cartError?<View style={styles.errorBox}><Text accessibilityRole="alert" style={styles.error}>{cartError}</Text><PremiumButton secondary label="Retry saved cart" onPress={()=>void retryCart()}/></View>:null}
    <StudioFeedback onDismiss={()=>{setManageError('');setQuoteError('');setManageNotice('')}} error={manageError||quoteError} notice={manageNotice} blocked={!!prompt||!!stockVariant||!!priceVariant}/>
    {detail&&store?<>
      <View style={[styles.hero,!detail.canManage&&styles.buyerHero,viewportWidth>=680&&styles.wideHero]}>
        <PremiumBackdrop mode="midnight"/>
        {cover?<Image source={{uri:cover}} style={styles.cover} resizeMode="cover" accessibilityLabel={store.name+' storefront cover'}/>:null}
        {cover?<View style={styles.coverShade}/>:null}
        {detail.canManage?<View style={styles.heroTop}><Text style={styles.kicker}>THE iEVENTPLUX MARKETPLACE</Text><Text style={styles.heroMark}>✦</Text></View>:null}
        <View style={styles.heroIdentity}>
          <View style={styles.logoBox}>{logo?<Image source={{uri:logo}} style={styles.logo} resizeMode="contain" accessibilityLabel={store.name+' store logo'}/>:<TileGlyph kind="store" size={39}/>}</View>
          <View style={styles.heroLabels}><LabelPill label={store.verificationState==='VERIFIED'?'✓ VERIFIED SELLER':'INDEPENDENT SELLER'} tone={store.verificationState==='VERIFIED'?'mint':'light'}/>
            <Text style={styles.storeTitle}>{store.name}</Text></View>
        </View>
        {store.tagline?<Text style={styles.heroTagline}>{store.tagline}</Text>:null}
        <View style={styles.heroBottom}><Text style={styles.heroMeta}>{[store.city,store.country].filter(Boolean).join(', ')}  ·  {store.category}</Text>
          <Text style={styles.heroCount}>{detail.products.length} products</Text></View>
      </View>
      {detail.canManage?<SellerToolsPanel key={slug} status={store.status} emailVerified={!!user?.emailVerifiedAt} busy={manageBusy}
        onAddProduct={()=>navigation.navigate('SellerProduct',{slug})}
        onChangeLogo={()=>void updateBranding('logo')}
        onChangeBanner={()=>void updateBranding('cover')}
        onPayments={()=>navigation.navigate('SellerPaymentSettings',{slug})}
        onVerify={()=>navigation.navigate('VerifyEmail')}
        onVisibilityChange={()=>askManage(
          store.status==='ACTIVE'?'Unpublish store?':'Publish store?',
          store.status==='ACTIVE'?'The storefront will no longer appear in public discovery.':'Your storefront will become publicly discoverable. Payment checkout remains disabled.',
          ()=>api.marketplace.updateStore(slug,{status:store.status==='ACTIVE'?'DRAFT':'ACTIVE'}),'Store status saved.',
        )}
        onAllStores={()=>navigation.navigate('SellerStudio')}/>:null}
      {detail.canManage&&store.description?<View style={styles.about}><Text style={styles.aboutTitle}>About this store</Text><Text style={styles.aboutText}>{store.description}</Text></View>:null}
      <View style={styles.notice}><Text style={styles.noticeIcon}>ⓘ</Text><View style={styles.noticeBody}>
        <Text style={styles.noticeTitle}>Product discovery & purchase requests</Text><Text style={styles.noticeText}>Request products from the seller. Online checkout and delivery are not yet available.</Text>
      </View></View>
      <SectionHeading title={focusedProduct?"Product details":"Products & inventory"} action={focusedProduct?"All products":undefined} onAction={focusedProduct?()=>{setFocusedProduct(undefined);navigation.setParams({productId:undefined})}:undefined}/>
      {!focusedProduct&&!detail.canManage?<View style={styles.catalogueControls}>
       <View style={styles.catalogueSearch}><Text style={styles.catalogueSearchIcon}>⌕</Text><TextInput value={catalogueQuery} onChangeText={setCatalogueQuery} placeholder="Search products" placeholderTextColor={styles.aboutText.color} accessibilityLabel="Search store products" returnKeyType="search" maxLength={100} style={styles.catalogueInput}/>{catalogueQuery?<Pressable accessibilityRole="button" accessibilityLabel="Clear product search" onPress={()=>setCatalogueQuery('')} style={styles.catalogueClear}><Text style={styles.reloadText}>×</Text></Pressable>:null}</View>
       <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catalogueCategoryRow}>{['',...categories].map(category=><Pressable key={category||'all'} accessibilityRole="button" accessibilityState={{selected:catalogueCategory===category}} onPress={()=>setCatalogueCategory(category)} style={styles.catalogueCategory}><View style={[styles.catalogueCategoryIcon,catalogueCategory===category&&styles.catalogueCategorySelected]}><TileGlyph kind="store" size={26}/></View><Text numberOfLines={2} style={[styles.catalogueCategoryText,catalogueCategory===category&&styles.catalogueCategoryActive]}>{category||'All'}</Text></Pressable>)}</ScrollView>
      </View>:null}
      {shownProducts.length===0?<View style={styles.empty}><TileGlyph kind="store" size={48}/><Text style={styles.emptyTitle}>{focusedProduct?"This product is unavailable.":query||catalogueCategory?"No matching products":"More products are on the way."}</Text>
        <Text style={styles.emptyBody}>{query||catalogueCategory?'Try another product search or category.':'This store has no published products yet. Check back as the seller adds new items.'}</Text></View>:
        !focusedProduct&&!detail.canManage?<CatalogueGrid>{shownProducts.map(item=><CatalogueCell key={item.id}><ProductTeaser item={item} basket={basket} locked={checkoutLocked} onOpen={()=>{setFocusedProduct(item.id);navigation.setParams({productId:item.id});scrollRef.current?.scrollTo({y:0,animated:false})}} onAdd={addToCart}/></CatalogueCell>)}</CatalogueGrid>:
        shownProducts.map(item=><ProductCard key={item.id} item={item} basket={basket} onEditDetails={detail.canManage&&store.status!=='SUSPENDED'&&item.status!=='ARCHIVED'?()=>navigation.navigate('SellerProduct',{slug,productId:item.id}):undefined} onChangeQty={changeQuantity} onAddToCart={addToCart} canSelect={!detail.canManage} selectionLocked={checkoutLocked} onStock={detail.canManage&&store.status!=='SUSPENDED'&&item.status!=='ARCHIVED'?openStock:undefined} onPublish={detail.canManage&&store.status!=='SUSPENDED'&&item.status!=='ARCHIVED'?()=>askManage(item.status==='ACTIVE'?'Unpublish product?':'Publish product?',item.status==='ACTIVE'?'The item will be hidden from buyers.':'The item will become available for discovery when the store is published.',()=>api.marketplace.publishProduct(item.id,item.status==='ACTIVE'?'DRAFT':'ACTIVE'),'Product status saved.'):undefined} manageBusy={manageBusy} onEditPrice={detail.canManage&&store.status!=='SUSPENDED'&&item.status!=='ARCHIVED'?(v)=>{setPriceVariant(v);setPriceText((v.priceMinor/100).toFixed(2));setPriceError('')}:undefined}/>)}
      {!detail.canManage&&store.description?<View style={styles.about}><Text style={styles.aboutTitle}>About this store</Text><Text style={styles.aboutText}>{store.description}</Text></View>:null}
    </>:null}
    {detail&&!detail.canManage?<Modal visible={cartOpen} animationType="slide" onRequestClose={()=>{if(!submitting)setCartOpen(false)}} accessibilityViewIsModal><SafeAreaView style={styles.screen} edges={['top','bottom']} accessibilityViewIsModal>
      <View style={styles.cartHeader}><View style={{flex:1}}><Text style={styles.basketTitle}>{submitted&&!selected.length?"Request submitted":"My cart"}</Text><Text style={styles.basketInfo}>{store?.name}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close cart" disabled={submitting} onPress={()=>setCartOpen(false)} style={styles.cartClose}><Text style={styles.reloadText}>Close</Text></Pressable></View>
      <ScrollView contentContainerStyle={styles.content}><View style={styles.basketPanel}>
      {(selected.length>0||!!submitted)&&<View accessibilityRole="summary" accessibilityLabel={'Purchase request progress: '+(submitted?'Request sent':quote?'Review':'Cart')} style={styles.cartSteps}>{['Cart','Review','Request'].map((step,index)=><View key={step} style={[styles.cartStep,index===(submitted?2:quote?1:0)&&styles.cartStepActive]}><Text style={[styles.cartStepText,index===(submitted?2:quote?1:0)&&styles.cartStepActiveText]}>{index+1}. {step}</Text></View>)}</View>}
      {submitted?<View accessibilityLiveRegion="polite" style={styles.successPanel}><View style={styles.successIcon}><Text style={styles.successTick}>✓</Text></View><Text style={styles.basketTitle}>Purchase request sent</Text><LabelPill label="Awaiting seller confirmation" tone="mint"/><Text style={styles.basketInfo}>Your request is saved under My purchase requests. No payment has been collected.</Text><Text style={styles.basketKicker}>REFERENCE</Text><Text selectable style={styles.basketInfo}>{submitted}</Text><PremiumButton label="View request details" onPress={()=>{setCartOpen(false);navigation.navigate('PurchaseRequests',{id:submitted})}}/><PremiumButton secondary label="All purchase requests" onPress={()=>{setCartOpen(false);navigation.navigate('PurchaseRequests')}}/></View>:null}
      <Text style={styles.basketKicker}>YOUR CART</Text>
      <Text style={styles.basketTitle}>Review your cart</Text>
      <Text style={styles.basketInfo}>{allCartCount} items across all sellers · {cartCount} from this seller. No stock is held.</Text>
      {otherCarts.length>0&&<View style={styles.specs}><Text accessibilityRole="header" style={styles.specTitle}>Other seller baskets</Text>{otherCarts.map(([key,lines])=><Pressable key={key} accessibilityRole="button" style={styles.reload} disabled={submitting} onPress={()=>{setCartOpen(false);navigation.navigate('MarketplaceStore',{slug:key,cart:true,productId:undefined})}}><Text style={styles.reloadText}>{key} · {Object.values(lines).reduce((n,q)=>n+q,0)} items · View basket ›</Text></Pressable>)}</View>}
      {selected.length>0?<>
      <Text style={styles.basketInfo}>Up to 15 options and 50 units per review.</Text>
      {selected.length>0?<Pressable accessibilityRole="button" disabled={checkoutLocked} style={[styles.reload,checkoutLocked&&styles.quoteDisabled]} onPress={()=>{quoteEpoch.current++;setBasket({});setQuote(null);setQuoteError('')}}><Text style={styles.reloadText}>Clear this seller's basket</Text></Pressable>:null}
      {selected.map(line=>{
        const product=detail.products.find(p=>p.variants.some(v=>v.id===line.variantId))
        const variant=product?.variants.find(v=>v.id===line.variantId)
        return <View key={line.variantId} style={[styles.quoteRow,{alignItems:'center'}]}>{product?.images[0]?<Image source={{uri:absoluteUrl(product.images[0])??undefined}} style={{width:48,height:48,borderRadius:10}}/>:null}<View style={{flex:1}}><Text style={styles.quoteLine}>{product?.name??'Unavailable item'} · {variant?.title??'Option'} × {line.quantity}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:4}}><Pressable accessibilityRole="button" accessibilityLabel="Decrease quantity" disabled={checkoutLocked} style={styles.qtyButton} onPress={()=>changeQuantity(line.variantId,line.quantity-1,variant?.available??0)}><Text style={styles.qtyGlyph}>−</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Increase quantity" disabled={checkoutLocked||!variant?.active||!canAddBasketUnit(basket,line.variantId,variant.available)} style={styles.qtyButton} onPress={()=>changeQuantity(line.variantId,line.quantity+1,variant?.available??0)}><Text style={styles.qtyGlyph}>+</Text></Pressable><Pressable accessibilityRole="button" disabled={checkoutLocked} onPress={()=>changeQuantity(line.variantId,0,variant?.available??0)} style={styles.cartRemove}><Text style={styles.reloadText}>Remove</Text></Pressable></View></View><Text style={styles.quotePrice}>{variant?formatMinor(variant.priceMinor*line.quantity,variant.currency):'—'}</Text></View>
      })}
      {unavailableLines.length>0&&!loading?<Text style={styles.quoteError} accessibilityRole="alert">Some selected items are no longer available in the chosen quantity. Reduce their quantities or clear the selection to start again.</Text>:null}
      {quoteError?<Text style={styles.quoteError} accessibilityRole="alert">{quoteError}</Text>:null}
      {selected.length&&!quote?<Text style={styles.basketTitle}>Estimated subtotal {formatMinor(estimate,'GHS')}</Text>:null}
      {!quote?<><Pressable accessibilityRole="button" disabled={!selected.length||unavailableLines.length>0||checkoutLocked} onPress={()=>void reviewBasket()}
        style={[styles.quoteButton,(!selected.length||unavailableLines.length>0||checkoutLocked)&&styles.quoteDisabled]}>
        <Text style={styles.quoteButtonText}>{quoteLoading?'Checking live catalogue…':'Review purchase request'}</Text>
      </Pressable></>:null}
      {quote?<View style={styles.quoteResult}><Text style={styles.basketTitle}>Purchase request review</Text>
        {quote.items.map(line=><View key={line.variantId} style={styles.quoteRow}>
          <Text style={styles.quoteLine}>{line.productName} · {line.variantTitle} × {line.quantity}</Text>
          <Text style={styles.quotePrice}>{formatMinor(line.lineMinor,line.currency)}</Text>
        </View>)}
        <View style={styles.quoteRow}><Text style={styles.quoteTotalLabel}>Merchandise subtotal</Text>
          <Text style={styles.quoteTotal}>{formatMinor(quote.totalMinor,quote.currency)}</Text></View>
        <Text style={styles.basketInfo}>{quote.notice} Seller confirmation required. No payment will be collected.</Text>
        {user?<PremiumButton label={submitting?'Submitting…':'Submit purchase request'} disabled={checkoutLocked} onPress={()=>void submitCheckout()}/>:<PremiumButton label="Sign in to submit request" onPress={()=>{setCartOpen(false);navigation.navigate('Login',{returnTo:'Marketplace'})}}/>}
      </View>:null}
      {!quote?<Text style={styles.basketInfo}>Review current prices before requesting seller confirmation. No payment or delivery is arranged here.</Text>:null}
      </>:!submitted?<View style={{gap:10}}><TileGlyph kind="store" size={48}/><Text style={styles.basketTitle}>{otherCarts.length?'This seller’s basket is empty':'Your cart is empty'}</Text><Text style={styles.basketInfo}>Add products to start a purchase request.</Text>{user&&<PremiumButton secondary label="My purchase requests" onPress={()=>{setCartOpen(false);navigation.navigate('PurchaseRequests')}}/>}</View>:null}
    </View></ScrollView><View style={styles.cartBar}><PremiumButton label="Continue shopping" secondary disabled={submitting} onPress={()=>setCartOpen(false)}/></View></SafeAreaView></Modal>:null}
    {detail&&user?<MarketplaceRequests userId={user.id} key={user.id+':'+slug+':'+detail.canManage} slug={slug} seller={detail.canManage} quote={null} onInventoryChanged={load} onSubmitted={()=>{}}/>:null}
    {detail&&!user?<Text style={styles.basketInfo}>Sign in to submit purchase requests.</Text>:null}
    {detail?<Pressable onPress={()=>void load()} style={styles.reload} accessibilityRole="button"><Text style={styles.reloadText}>Refresh catalogue  ↻</Text></Pressable>:null}
  </ScrollView>
    {detail&&!detail.canManage?<View style={styles.cartBar}><Text style={styles.cartCount} accessibilityLiveRegion="polite">{cartNotice?cartNotice+'\n':''}{cartReady?allCartCount+' '+(allCartCount===1?'item':'items')+' in total cart':'Loading cart…'}{cartCount>0?' · This seller: '+cartCount+' · '+formatMinor(estimate,'GHS'):''}</Text><Pressable accessibilityRole="button" onPress={()=>{setCartOpen(true);setCartNotice('')}} style={styles.cartAction}><Text style={styles.quoteButtonText}>View cart</Text></Pressable></View>:null}
    <ActionDialog prompt={prompt} busy={manageBusy} onDismiss={()=>setPrompt(null)}/>
    <Modal transparent animationType="fade" visible={stockVariant!==null} onRequestClose={()=>{if(!manageBusy)setStockVariant(null)}} accessibilityViewIsModal><View style={styles.priceBackdrop}><View style={styles.priceDialog}><Text style={styles.basketTitle}>Record stock movement</Text><Text style={styles.basketInfo}>{stockVariant?.title} · {stockVariant?.sku}</Text><StudioField label="Quantity change" hint="Positive to receive, negative to remove" keyboardType="numbers-and-punctuation" value={stockDelta} onChangeText={v=>{setStockDelta(v);stockKey.current=Crypto.randomUUID()}} editable={!manageBusy}/><StudioField label="Reason" value={stockReason} onChangeText={v=>{setStockReason(v);stockKey.current=Crypto.randomUUID()}} maxLength={200} editable={!manageBusy}/><StudioFeedback error={stockError}/><PremiumButton label={manageBusy?'Saving…':'Record movement'} disabled={manageBusy} onPress={()=>void saveStock()}/><PremiumButton label="Cancel" secondary disabled={manageBusy} onPress={()=>setStockVariant(null)}/></View></View></Modal>
    <Modal transparent animationType="fade" visible={priceVariant!==null} onRequestClose={()=>{if(!priceBusy)setPriceVariant(null)}} accessibilityViewIsModal>
      <View style={styles.priceBackdrop}><View style={styles.priceDialog}>
        <Text style={styles.basketTitle}>Edit product price</Text>
        <Text style={styles.basketInfo}>{priceVariant?.title} · {priceVariant?.sku}. Inventory is unchanged.</Text>
        <Text style={styles.variantName}>New price (₵)</Text>
        <TextInput accessibilityLabel="New price in Ghana cedis" keyboardType="decimal-pad" editable={!priceBusy} value={priceText} onChangeText={setPriceText} style={styles.priceInput}/>
        {priceError?<Text accessibilityRole="alert" style={styles.quoteError}>{priceError}</Text>:null}
        <Pressable accessibilityRole="button" disabled={priceBusy} onPress={()=>void savePrice()} style={styles.quoteButton}><Text style={styles.quoteButtonText}>{priceBusy?'Saving…':'Save price'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={priceBusy} onPress={()=>setPriceVariant(null)} style={styles.reload}><Text style={styles.reloadText}>Cancel</Text></Pressable>
      </View></View>
    </Modal>
  </>
}
function ProductCard({item,basket,onEditDetails,onChangeQty,onAddToCart,canSelect,selectionLocked,onEditPrice,onStock,onPublish,manageBusy}:{item:NativeMarketplaceProduct;basket:Record<string,number>;onEditDetails?:()=>void;onChangeQty:(id:string,next:number,available:number)=>void;onAddToCart:(v:NativeMarketplaceProduct['variants'][number])=>void;canSelect:boolean;selectionLocked:boolean;onEditPrice?: (variant:NativeMarketplaceProduct['variants'][number])=>void;onStock?:(variant:NativeMarketplaceProduct['variants'][number])=>void;onPublish?:()=>void;manageBusy:boolean}){
 const styles=useAdaptiveStyles(baseStyles)
  const specs=productSpecifications(item)
  const priced=item.variants.filter(variant=>variant.priceMinor>=0)
  const from=priced.length?priced.reduce((min,v)=>v.priceMinor<min.priceMinor?v:min,priced[0]!):null
  return <View style={styles.detailCard}>
    <ProductGallery images={item.images} name={item.name}/>
    {canSelect&&item.productKind==='GOODS'&&item.status==='ACTIVE'&&<NativeProductModel id={item.id} name={item.name}/>}
    <View style={styles.cardBody}>
      <Text style={styles.productName}>{item.name}</Text>{!canSelect?<LabelPill label={item.status} tone={item.status==='ACTIVE'?'mint':'light'}/>:null}
      {item.brand?<Text style={styles.brand}>By {item.brand}</Text>:null}
      {from?<Text style={styles.price}>From {formatMinor(from.priceMinor,from.currency)}</Text>:null}
      <View style={styles.specs}><Text accessibilityRole="header" style={styles.specTitle}>Product description</Text><Text style={styles.productDescription}>{item.description?.trim()||item.shortDesc?.trim()||'The seller has not provided a product description.'}</Text></View>
      <View style={styles.specs}><Text accessibilityRole="header" style={styles.specTitle}>Product specifications</Text>
        {specs.map(([key,value])=><View key={key} style={styles.specRow}><Text style={styles.specKey}>{key}</Text><Text style={styles.specValue}>{value}</Text></View>)}
        {!specs.some(([key])=>!['Brand','Category'].includes(key))&&<Text style={styles.productDescription}>No additional technical specifications supplied by the seller.</Text>}
      </View>
      {item.variants.length>0?<View style={styles.variants}><Text accessibilityRole="header" style={styles.variantsTitle}>Available options</Text>
        {item.variants.map(variant=><View key={variant.id} style={styles.variant}>
          <View style={styles.variantDetails}><View style={{flex:1}}><Text style={styles.variantName}>{variant.title}</Text><Text style={styles.variantSku}>SKU {variant.sku}</Text></View>
          <View style={styles.variantRight}><Text style={styles.variantPrice}>{formatMinor(variant.priceMinor,variant.currency)}</Text>
            <Text style={[styles.variantStock,variant.available===0&&styles.variantOut]}>{variant.available>0?`${variant.available} in stock`:'Out of stock'}</Text>
          </View></View>
          {onEditPrice&&variant.active?<Pressable accessibilityRole="button" onPress={()=>onEditPrice(variant)} style={styles.reload}><Text style={styles.reloadText}>Edit price</Text></Pressable>:null}
          {onStock&&variant.active?<PremiumButton label="Adjust stock" secondary disabled={manageBusy} onPress={()=>onStock(variant)}/>:null}
          <View style={styles.variantActions}>
          {canSelect&&item.productKind==='GOODS'&&variant.active&&(basket[variant.id]??0)>0?<View style={styles.qtyGroup}>
            <Pressable accessibilityRole="button" accessibilityLabel={'Remove one '+variant.title}
              disabled={selectionLocked||!(basket[variant.id]??0)} style={[styles.qtyButton,(selectionLocked||!(basket[variant.id]??0))&&styles.qtyDisabled]}
              onPress={()=>onChangeQty(variant.id,(basket[variant.id]??0)-1,variant.available)}><Text style={styles.qtyGlyph}>−</Text></Pressable>
            <Text style={styles.qtyText}>{basket[variant.id]??0}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={'Add one '+variant.title}
              disabled={selectionLocked||!canAddBasketUnit(basket,variant.id,variant.available)}
              style={[styles.qtyButton,(selectionLocked||!canAddBasketUnit(basket,variant.id,variant.available))&&styles.qtyDisabled]}
              onPress={()=>onChangeQty(variant.id,(basket[variant.id]??0)+1,variant.available)}><Text style={styles.qtyGlyph}>+</Text></Pressable>
          </View>:null}
          {canSelect&&item.productKind==='GOODS'&&variant.active?<Pressable accessibilityRole="button" accessibilityLabel={'Add to cart: '+item.name+', '+variant.title} disabled={selectionLocked||!canAddBasketUnit(basket,variant.id,variant.available)} onPress={()=>onAddToCart(variant)} style={[styles.cartAction,styles.variantCartAction,(selectionLocked||!canAddBasketUnit(basket,variant.id,variant.available))&&styles.quoteDisabled]}><Text style={styles.quoteButtonText}>{variant.available<=0?'Out of stock':basket[variant.id]?'Add another':'Add to cart'}</Text></Pressable>:null}
          </View>
        </View>)}
      </View>:null}
      {onEditDetails?<PremiumButton label="Edit product details & photos" secondary disabled={manageBusy} onPress={onEditDetails}/>:null}
      {onPublish?<PremiumButton label={item.status==='ACTIVE'?'Unpublish product':'Publish product'} secondary disabled={manageBusy} onPress={onPublish}/>:null}
      {canSelect&&item.productKind!=='GOODS'?<View style={styles.checkoutNotice}><Text style={styles.checkoutNoticeText}>Catalogue listing only · Checkout & delivery not yet available</Text></View>:null}
    </View>
  </View>
}
function ProductTeaser({item,basket,locked,onOpen,onAdd}:{item:NativeMarketplaceProduct;basket:Record<string,number>;locked:boolean;onOpen:()=>void;onAdd:(variant:NativeMarketplaceProduct['variants'][number])=>void}){
 const styles=useAdaptiveStyles(baseStyles),variants=item.variants.filter(v=>v.active),v=variants.length===1?variants[0]:undefined
 const {fontScale}=useWindowDimensions()
 const min=cataloguePrice(variants)
 return <View style={[styles.card,{flex:1}]}><Pressable accessibilityRole="button" accessibilityLabel={'View product '+item.name} onPress={onOpen}><View style={styles.cataloguePhoto}><DiscoveryArtwork uri={item.images[0]} title={item.name} kind="store" resizeMode="contain" style={styles.catalogueArtwork}/></View><View style={styles.catalogueCopy}><Text style={[styles.teaserPrice,{height:textSlot(2,20,fontScale),lineHeight:20}]} numberOfLines={2}>{min?(min.from?'From ':'')+formatMinor(min.minor,min.currency):'View details'}</Text><Text style={[styles.teaserName,{height:textSlot(2,18,fontScale)}]} numberOfLines={2} ellipsizeMode="tail">{item.name}</Text></View></Pressable><View style={styles.teaserActions}>{v&&item.productKind==='GOODS'?<Pressable accessibilityRole="button" accessibilityLabel={'Add to cart: '+item.name+', '+v.title} disabled={locked||!canAddBasketUnit(basket,v.id,v.available)} onPress={()=>onAdd(v)} style={[styles.cartAction,(locked||!canAddBasketUnit(basket,v.id,v.available))&&styles.quoteDisabled]}><Text style={styles.quoteButtonText}>{v.available<=0?'Out of stock':(basket[v.id]??0)>0?'Add another':'Add to cart'}</Text></Pressable>:<Pressable accessibilityRole="button" onPress={onOpen} style={styles.reload}><Text style={styles.reloadText}>View details ›</Text></Pressable>}</View></View>
}
const baseStyles=StyleSheet.create({
  catalogueControls:{gap:8},catalogueSearch:{flexDirection:'row',alignItems:'center',gap:8,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,paddingHorizontal:10,backgroundColor:mobileDesign.white,minHeight:44},catalogueSearchIcon:{color:mobileDesign.inkMuted,fontSize:20},catalogueInput:{flex:1,minHeight:44,color:mobileDesign.ink,fontSize:13},catalogueClear:{width:44,height:44,alignItems:'center',justifyContent:'center'},catalogueCategoryRow:{gap:10,paddingVertical:3},catalogueCategory:{width:67,alignItems:'center',gap:3},catalogueCategoryIcon:{width:48,height:48,borderRadius:24,alignItems:'center',justifyContent:'center',backgroundColor:mobileDesign.canvas,borderWidth:1,borderColor:mobileDesign.border},catalogueCategorySelected:{borderColor:mobileDesign.emerald,borderWidth:2,backgroundColor:mobileDesign.mintSoft},catalogueCategoryText:{fontSize:11,lineHeight:15,color:mobileDesign.inkMuted,textAlign:'center'},catalogueCategoryActive:{color:mobileDesign.emerald,fontWeight:'700'},cataloguePhoto:{margin:6,borderRadius:10,overflow:'hidden',aspectRatio:1,backgroundColor:mobileDesign.canvas},catalogueArtwork:{width:'100%',height:'100%',backgroundColor:mobileDesign.canvas},catalogueCopy:{paddingHorizontal:8,paddingTop:2,paddingBottom:5,gap:2},
  teaserName:{fontSize:14,lineHeight:18,fontWeight:'700',color:mobileDesign.ink},teaserPrice:{fontSize:14,fontWeight:'800',color:mobileDesign.emerald},teaserActions:{paddingHorizontal:8,paddingBottom:8,marginTop:'auto'},
  cartSteps:{flexDirection:'row',flexWrap:'wrap',gap:4,backgroundColor:mobileDesign.mintSoft,borderRadius:12,padding:4},cartStep:{flexGrow:1,minWidth:68,paddingVertical:8,paddingHorizontal:4,borderRadius:8,alignItems:'center'},cartStepActive:{backgroundColor:mobileDesign.emerald},cartStepText:{fontSize:12,fontWeight:'700',color:mobileDesign.inkMuted},cartStepActiveText:{color:'#fff'},
  cartBar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,paddingHorizontal:10,paddingVertical:6,backgroundColor:'#fff',borderTopWidth:1,borderColor:mobileDesign.border},
  cartHeader:{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:14,paddingVertical:8,backgroundColor:'#fff',borderBottomWidth:1,borderColor:mobileDesign.border},cartClose:{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:22,backgroundColor:mobileDesign.mintSoft},
  cartCount:{fontSize:14,fontWeight:'700',color:mobileDesign.ink,flex:1},
  cartAction:{minHeight:44,alignSelf:'flex-start',backgroundColor:mobileDesign.emerald,borderRadius:12,paddingHorizontal:14,justifyContent:'center',alignItems:'center'},
  cartRemove:{minHeight:44,justifyContent:'center',paddingHorizontal:8},
  priceBackdrop:{flex:1,justifyContent:"center",padding:20,backgroundColor:"rgba(9,21,33,.70)"},priceDialog:{backgroundColor:"#fff",borderRadius:14,padding:14,gap:8},priceInput:{borderWidth:1,borderColor:mobileDesign.border,borderRadius:9,padding:8,fontSize:15,minHeight:44,color:mobileDesign.ink},
  screen:{flex:1,backgroundColor:mobileDesign.canvas},content:{padding:12,paddingBottom:24,gap:10},loader:{margin:22},
  hero:{backgroundColor:mobileDesign.forestDeep,borderRadius:14,overflow:'hidden',padding:10,minHeight:120,gap:5,
    shadowColor:mobileDesign.forestDeep,shadowOpacity:.04,shadowRadius:8,shadowOffset:{width:0,height:2},elevation:1},
  buyerHero:{minHeight:0,gap:4,padding:10},
  wideHero:{minHeight:180,justifyContent:'space-between',padding:16},
  cover:{...StyleSheet.absoluteFillObject,width:'100%',height:'100%'},coverShade:{position:'absolute',top:0,bottom:0,left:0,right:0,backgroundColor:'rgba(6,23,34,.48)'},
  heroTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},kicker:{color:'#e1f7e8',fontSize:10,fontWeight:'900',letterSpacing:1.1},heroMark:{fontSize:17,color:mobileDesign.gold},
  heroIdentity:{flexDirection:'row',alignItems:'center',gap:12},
  logoBox:{height:52,width:52,borderRadius:14,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',overflow:'hidden',borderColor:'#ffffffbd',borderWidth:3},
  logo:{height:'100%',width:'100%'},heroLabels:{flex:1,alignItems:'flex-start',gap:3},
  storeTitle:{fontSize:21,lineHeight:26,fontWeight:'900',color:'#fff',letterSpacing:-.8},
  heroTagline:{fontSize:13,lineHeight:20,color:'#e8f7ed',marginTop:0},
  heroBottom:{borderTopWidth:1,borderTopColor:'#ffffff3f',marginTop:2,paddingTop:6,flexDirection:'row',justifyContent:'space-between',gap:9,alignItems:'center'},
  heroMeta:{fontSize:11,color:'#d1e8e0',flex:1},heroCount:{color:'#fff',fontSize:11,fontWeight:'900'},
  about:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,padding:10,gap:6},
  aboutTitle:{fontSize:16,fontWeight:'900',color:mobileDesign.ink},aboutText:{fontSize:13,lineHeight:22,color:mobileDesign.inkMuted},
  notice:{backgroundColor:mobileDesign.mintSoft,borderRadius:12,padding:9,flexDirection:'row',gap:7},noticeIcon:{fontSize:18,color:mobileDesign.emerald},
  noticeBody:{flex:1,gap:5},noticeTitle:{fontSize:13,fontWeight:'900',color:mobileDesign.emerald},noticeText:{fontSize:11,lineHeight:19,color:'#37665c'},
  empty:{padding:14,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:24,alignItems:'center',gap:12},
  emptyTitle:{color:mobileDesign.ink,fontSize:20,fontWeight:'900',textAlign:'center'},emptyBody:{color:mobileDesign.inkMuted,fontSize:12,lineHeight:20,textAlign:'center'},
  card:{backgroundColor:'#fff',borderRadius:14,overflow:'hidden',borderWidth:1,borderColor:mobileDesign.border,
    shadowColor:mobileDesign.shadow,shadowOpacity:.025,shadowRadius:8,shadowOffset:{width:0,height:2},elevation:1},
  photoWrap:{height:158,backgroundColor:mobileDesign.forest,overflow:'hidden'},productImage:{width:'100%',height:'100%'},
  productPlaceholder:{flex:1,alignItems:'center',justifyContent:'center',overflow:'hidden'},
  productCategory:{position:'absolute',top:14,left:14,backgroundColor:'#0b2737d7',paddingVertical:8,paddingHorizontal:11,borderRadius:11,borderWidth:1,borderColor:'#ffffff55'},
  productCategoryText:{fontSize:10,fontWeight:'900',color:'#fff',letterSpacing:.3},
  detailCard:{gap:10},cardBody:{paddingHorizontal:2,paddingVertical:8,gap:10},productName:{fontSize:21,lineHeight:27,fontWeight:'600',color:mobileDesign.ink},
  brand:{fontSize:12,color:mobileDesign.inkMuted,fontWeight:'500'},productDescription:{fontSize:14,lineHeight:22,color:mobileDesign.inkMuted},
  price:{fontSize:22,color:mobileDesign.ink,fontWeight:'600',marginTop:2},
  specs:{paddingVertical:8,gap:9,borderTopWidth:1,borderTopColor:mobileDesign.border},specTitle:{fontSize:15,lineHeight:21,fontWeight:'600',color:mobileDesign.ink},
  specRow:{flexDirection:'row',justifyContent:'space-between',gap:14},specKey:{color:mobileDesign.inkMuted,fontSize:13,lineHeight:19,flex:1},specValue:{color:mobileDesign.ink,fontSize:13,lineHeight:19,fontWeight:'500',flex:1,textAlign:'right'},
  variants:{gap:10,marginTop:4},variantsTitle:{fontSize:15,lineHeight:21,fontWeight:'600',color:mobileDesign.ink},
  variant:{gap:6,borderRadius:10,borderWidth:1,borderColor:mobileDesign.border,padding:8},
  variantDetails:{flexDirection:'row',alignItems:'center',gap:12},
  variantName:{fontSize:14,fontWeight:'600',color:mobileDesign.ink},variantSku:{fontSize:12,color:mobileDesign.inkSoft,marginTop:3},
  variantRight:{alignItems:'flex-end'},variantPrice:{fontSize:14,color:mobileDesign.ink,fontWeight:'600'},
  variantStock:{fontSize:10,color:mobileDesign.emerald,marginTop:4},variantOut:{color:'#b34843'},
  variantActions:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8,marginTop:4},
  variantCartAction:{marginLeft:'auto',alignSelf:'center',flexShrink:1},
  qtyGroup:{flexDirection:'row',alignItems:'center',gap:6,justifyContent:'flex-start'},
  qtyButton:{height:44,width:44,borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,backgroundColor:'#f5faf7',alignItems:'center',justifyContent:'center'},
  qtyDisabled:{opacity:.35},qtyGlyph:{fontSize:21,fontWeight:'900',color:mobileDesign.emerald},
  qtyText:{fontSize:13,fontWeight:'900',color:mobileDesign.ink,minWidth:26,textAlign:'center'},
  successPanel:{gap:12},successIcon:{width:48,height:48,borderRadius:24,alignItems:'center',justifyContent:'center',backgroundColor:mobileDesign.emerald},successTick:{color:'#fff',fontSize:26,fontWeight:'800'},
  basketPanel:{padding:14,backgroundColor:'#fff',borderRadius:18,gap:12},
  basketKicker:{fontSize:10,fontWeight:'900',letterSpacing:1.1,color:mobileDesign.emerald},
  basketTitle:{fontSize:19,lineHeight:25,fontWeight:'900',color:mobileDesign.ink},
  basketInfo:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted},
  quoteButton:{minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:12,backgroundColor:mobileDesign.emerald,padding:12},
  quoteDisabled:{opacity:.45},quoteButtonText:{color:'#fff',fontSize:12,fontWeight:'900'},
  quoteError:{color:theme.colors.danger,fontSize:12,lineHeight:18},
  quoteResult:{backgroundColor:'#f5faf7',padding:13,borderRadius:15,gap:11},
  quoteRow:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:9},
  quoteLine:{flex:1,fontSize:13,lineHeight:19,color:mobileDesign.ink},
  quotePrice:{fontSize:12,fontWeight:'900',color:mobileDesign.emerald},
  quoteTotalLabel:{fontSize:13,fontWeight:'900',color:mobileDesign.ink},
  quoteTotal:{fontSize:18,fontWeight:'900',color:mobileDesign.emerald},
  checkoutNotice:{backgroundColor:'#eef1f3',minHeight:48,borderRadius:14,justifyContent:'center',alignItems:'center',paddingHorizontal:11},
  checkoutNoticeText:{fontSize:12,color:mobileDesign.inkMuted,fontWeight:'900',textAlign:'center'},
  reload:{minHeight:44,borderRadius:15,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:'#fff',alignItems:'center',justifyContent:'center'},
  reloadText:{color:mobileDesign.emerald,fontSize:12,fontWeight:'900'},
  errorBox:{padding:15,borderRadius:15,backgroundColor:'#fff0ed',gap:9},error:{color:theme.colors.danger,fontSize:12,lineHeight:18},
  retry:{alignSelf:'flex-start',minHeight:37,justifyContent:'center'},retryText:{color:mobileDesign.emerald,fontWeight:'900',fontSize:12},
})
