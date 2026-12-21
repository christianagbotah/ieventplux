import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/**
 * Event detail — GET /api/v1/events/{id|slug} → ticket types → checkout.
 *
 * Purchase flow (POST /api/v1/orders, then POST /api/v1/payments/initiate):
 *  1. POST /orders reserves inventory and returns `orderReference`
 *     (status PENDING_PAYMENT for paid orders; DRAFT for free RSVP-style ones).
 *  2. POST /payments/initiate returns `checkoutUrl` — Hubtel's hosted checkout
 *     page (or the dev simulator, which returns a relative URL the client
 *     resolves against the API base).
 *  3. We open it in the system browser with Linking.openURL. Payment state only
 *     ever changes via provider callbacks/reconciliation server-side — never
 *     via the return URL. When the deployment is configured to do so, the
 *     browser returns to the app through the `ieventplux://order/{reference}`
 *     deep link (handled in App.tsx's linking config → MyTickets).
 *  4. Free orders skip payment: tickets are issued straight to My tickets.
 *
 * Store-billing honesty note: physical event tickets may be sold via Hubtel
 * hosted checkout (external browser). Digital-only access/subscriptions sold
 * inside a native app require Apple/Google store billing — see
 * docs/NATIVE_MODULES.md. No in-app purchase code exists in this scaffold.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  useWindowDimensions,
  Text,
  View,
} from 'react-native'
import {
  ApiClientError,
  absoluteUrl,
  api,
  formatDateTime,
  formatMinor,
  type EventDetailResponse,
  type TicketType,
} from '../api/client'
import Svg,{Path,Circle,Rect} from 'react-native-svg'
import {FeedbackDialog} from '../components/FeedbackDialog'
import { theme } from '../theme'
import {PremiumBackdrop,SectionHeading,TileGlyph,mobileDesign} from '../ui/PremiumUI'
import { EventProgrammeSections } from '../components/EventProgrammeSections'
import { EventDemandCard } from '../components/EventDemandCard'
import {EventLiveEngagement} from '../components/EventLiveEngagement'
import { eventTimeLabel } from '../lib/event-programme'
import {publicEventLinks} from '../lib/event-sharing'
import type { EventDetailScreenProps } from '../navigation'

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: EventDetailResponse }

export default function EventDetailScreen({ navigation, route }: EventDetailScreenProps) {
 const styles=useAdaptiveStyles(baseStyles)

  const { eventId } = route.params
  const scrollRef=useRef<ScrollView>(null)
  const revealEngagement=useCallback((y:number)=>scrollRef.current?.scrollTo({y:Math.max(0,y-12),animated:true}),[])
  const { width, fontScale } = useWindowDimensions()
  const stackSocial = width < 360 || fontScale >= 1.3
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  /** ticketTypeId → selected quantity (bounded by perBuyerLimit server-side too). */
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [buying, setBuying] = useState(false)
  const [alert,setAlert]=useState<{kind:'error'|'info'|'success';message:string;openTickets?:boolean}|null>(null)
  const buyLock=useRef(false)

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const data = await api.events.get(eventId)
      setState({ status: 'ready', data })
    } catch (err) {
      setState({
        status: 'error',
        message: err instanceof ApiClientError ? err.message : 'Could not load this event. Check your connection and try again.',
      })
    }
  }, [eventId])

  useEffect(() => {
    void load()
  }, [load])

  const setQty = (tt: TicketType, next: number) => {
    setQuantities((prev) => {
      const current = prev[tt.id] ?? 0
      const remaining = tt.quota > 0 ? Math.max(0, tt.quota - tt.soldCount - tt.reservedCount) : null
      const upper = Math.min(Math.max(1, tt.perBuyerLimit), remaining ?? Number.MAX_SAFE_INTEGER)
      const bounded = Math.max(0, Math.min(upper, next))
      return bounded === current ? prev : { ...prev, [tt.id]: bounded }
    })
  }

  const selectedItems = useMemo(() => {
    if (state.status !== 'ready') return []
    return state.data.event.ticketTypes
      .map((tt) => ({ tt, qty: quantities[tt.id] ?? 0 }))
      .filter(({ qty }) => qty > 0)
  }, [state, quantities])

  const estimatedMinor = useMemo(
    () => selectedItems.reduce((sum, { tt, qty }) => sum + tt.priceMinor * qty, 0),
    [selectedItems]
  )

  const openProgramme = async (path: string) => {
    const url = absoluteUrl(path)
    if (!url) {
      setAlert({kind:'error',message:'Programme unavailable. This app is not configured with a secure event server address.'})
      return
    }
    try {
      await Linking.openURL(url)
    } catch {
      setAlert({kind:'error',message:'Unable to open programme. Try again when your browser and internet connection are available. Invitation-only documents may require signing in on the website.'})
    }
  }

  const buy = async () => {
    if (state.status !== 'ready'||buyLock.current||alert?.openTickets) return
    if (selectedItems.length === 0) {
      setAlert({kind:'info',message:'Choose at least one ticket type and quantity first.'})
      return
    }
    buyLock.current=true;setBuying(true);setAlert(null)
    try {
      const order = await api.orders.create({
        eventId: state.data.event.id,
        items: selectedItems.map(({ tt, qty }) => ({ ticketTypeId: tt.id, qty })),
      })

      if (order.kind === 'FREE' || order.status !== 'PENDING_PAYMENT') {
        setAlert({kind:order.status==='PAID'?'success':'info',message:order.status==='PAID'?`Order ${order.orderReference} is confirmed. Your tickets are in My tickets.`:`Order ${order.orderReference} received. Check My tickets for the current server-confirmed status.`,openTickets:true})
        return
      }

      const payment = await api.payments.initiate(order.orderReference)
      const checkout = absoluteUrl(payment.checkoutUrl)
      if (!checkout) {
        throw new ApiClientError('NO_CHECKOUT_URL', 'The server did not return a usable checkout URL.', 0)
      }
      await Linking.openURL(checkout)
      setAlert({kind:'info',message:`Complete payment for ${order.orderReference} in your browser. My tickets will refresh when you return; tickets appear only after server confirmation.`})
    } catch (err) {
      setAlert({kind:'error',message:err instanceof ApiClientError ? err.message : 'Unexpected error during checkout.'})
    } finally {
      buyLock.current=false;setBuying(false)
    }
  }

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    )
  }

  if (state.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Event unavailable</Text>
        <Text style={styles.mutedCenter}>{state.message}</Text>
        <Pressable style={styles.retryButton} onPress={() => void load()} accessibilityRole="button">
          <Text style={styles.retryButtonText}>Try again</Text>
        </Pressable>
      </View>
    )
  }

  const { event, stats, canManage } = state.data
  const publicLinks=publicEventLinks(event)
  const sharePublicEvent=async()=>{
    if(!publicLinks)return
    const url=absoluteUrl(publicLinks.share)
    if(!url||!url.startsWith('https://')){setAlert({kind:'error',message:'A secure public event link is unavailable.'});return}
    try{await Share.share({message:event.title+' · '+url})}
    catch{setAlert({kind:'error',message:'Unable to open sharing. Try again.'})}
  }
  const downloadCalendar=async()=>{
    if(!publicLinks)return
    const url=absoluteUrl(publicLinks.calendar)
    if(!url||!url.startsWith('https://')){setAlert({kind:'error',message:'A secure calendar file link is unavailable.'});return}
    try{await Linking.openURL(url)}
    catch{setAlert({kind:'error',message:'Could not open the calendar download.'})}
  }
  const currency = event.ticketTypes.find((tt) => tt.priceMinor > 0)?.currency ?? 'GHS'

  return (
    <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={styles.content}>
      <FeedbackDialog error={alert?.kind==='error'?alert.message:undefined} notice={alert?.kind!=='error'?alert?.message:undefined} kind={alert?.kind??'info'} onDismiss={()=>{const open=alert?.openTickets;setAlert(null);if(open)navigation.navigate('MyTickets')}}/>
      <View style={styles.coverShell}>
        {event.coverImageUrl && absoluteUrl(event.coverImageUrl) ?
          <Image source={{uri:absoluteUrl(event.coverImageUrl)!}} style={styles.cover} resizeMode="cover" accessibilityLabel={event.title+' event artwork'}/>:
          <View style={[styles.cover,styles.coverPlaceholder]}><PremiumBackdrop mode="midnight"/><Text style={styles.coverPlaceholderText} numberOfLines={3}>{event.title}</Text></View>}
        
      </View>

      <View style={styles.eventHeading}>
        <View style={styles.eventBadges}>
          <View style={styles.statusBadge}><Text style={styles.statusBadgeText}>{event.status === 'LIVE' ? '● LIVE NOW' : event.status.replace(/_/g,' ')}</Text></View>
          <View style={styles.modeBadge}><Text style={styles.modeBadgeText}>{event.mode === 'VIRTUAL' ? 'ONLINE' : event.mode === 'HYBRID' ? 'HYBRID' : 'IN PERSON'}</Text></View>
        </View>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.eventOrganizer}>Hosted by <Text style={styles.organizerName}>{event.org.name}</Text></Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}><Text style={styles.infoIcon}>◷</Text><View style={styles.infoBody}><Text style={styles.infoLabel}>DATE & TIME</Text><Text style={styles.infoValue}>{eventTimeLabel(event.startsAt,event.timezone)}</Text><Text style={styles.infoSub}>Timezone: {event.timezone.replace(/_/g,' ')}</Text></View></View>
          <View style={styles.infoDivider}/>
          <View style={styles.infoRow}><Text style={styles.infoIcon}>⌖</Text><View style={styles.infoBody}><Text style={styles.infoLabel}>LOCATION</Text><Text style={styles.infoValue}>{event.mode === 'VIRTUAL' ? 'Online event' : event.venue?.name || 'Venue to be announced'}</Text>
            {event.venue?.address ? <Text style={styles.infoSub}>{event.venue.address}{event.venue.city ? ', '+event.venue.city : ''}</Text> : event.city && event.visibility !== 'INVITE_ONLY' ? <Text style={styles.infoSub}>{event.city}</Text> : null}
          </View></View>
          <View style={styles.infoDivider}/>
          <View style={styles.infoRow}><Text style={styles.infoIcon}>♧</Text><View style={styles.infoBody}><Text style={styles.infoLabel}>EVENT COMMUNITY</Text><Text style={styles.infoValue}>{stats.going.toLocaleString('en-US')} interested</Text></View></View>
        </View>
        {event.summary ? <Text style={styles.summary}>{event.summary}</Text> : null}
        {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
      </View>

      <EventLiveEngagement eventId={event.id} eventStatus={event.status} onSignIn={()=>navigation.navigate('Login')} onReveal={revealEngagement}/>
      <EventDemandCard key={event.id} event={event} canManage={canManage} />
      <View style={styles.ticketsHeading}><SectionHeading title="Tickets & entry"/></View>
      {event.ticketTypes.length === 0 ? (
        <Text style={styles.muted}>No ticket types are on sale for this event yet.</Text>
      ) : (
        event.ticketTypes.map((tt) => (
          <TicketTypeRow
            key={tt.id}
            ticketType={tt}
            qty={quantities[tt.id] ?? 0}
            onDecrement={() => setQty(tt, (quantities[tt.id] ?? 0) - 1)}
            onIncrement={() => setQty(tt, (quantities[tt.id] ?? 0) + 1)}
          />
        ))
      )}

      {selectedItems.length>0?<View style={styles.totalSummary}><Text style={styles.totalSummaryText}>{selectedItems.reduce((n,item)=>n+item.qty,0)} {selectedItems.reduce((n,item)=>n+item.qty,0)===1?'pass':'passes'} selected</Text><Text style={styles.totalSummaryAmount}>{estimatedMinor===0?'Free':formatMinor(estimatedMinor,currency)}</Text></View>:null}
      <Pressable
        style={[styles.buyButton, (buying || selectedItems.length === 0) && styles.buyButtonDisabled]}
        onPress={() => void buy()}
        disabled={buying || selectedItems.length === 0}
        accessibilityRole="button"
        accessibilityLabel="Buy tickets"
      >
        {buying ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <Text style={styles.buyButtonText}>
            {selectedItems.length === 0
              ? 'Select tickets to continue'
              : estimatedMinor === 0
                ? 'Reserve — Free'
                : `Buy — ${formatMinor(estimatedMinor, currency)}`}
          </Text>
        )}
      </Pressable>
      <Text style={styles.footnote}>
        Paid checkout opens securely in your browser. Tickets appear once payment is confirmed.
      </Text>

      {publicLinks?<View style={{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:10}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Share event" style={styles.publicAction} onPress={()=>void sharePublicEvent()}><Svg width={18} height={18} viewBox="0 0 24 24" stroke={styles.publicActionText.color} fill="none" strokeWidth={1.8}><Path d="M8 12L16 7M8 12L16 17"/><Circle cx={6} cy={12} r={3}/><Circle cx={18} cy={5} r={3}/><Circle cx={18} cy={19} r={3}/></Svg><Text style={styles.publicActionText}>Share Event</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Add to calendar" style={styles.publicAction} onPress={()=>void downloadCalendar()}><Svg width={18} height={18} viewBox="0 0 24 24" stroke={styles.publicActionText.color} fill="none" strokeWidth={1.8} strokeLinecap="round"><Rect x={3} y={5} width={18} height={16} rx={2}/><Path d="M7 3V7M17 3V7M3 10H21M12 13V18M9.5 15.5H14.5"/></Svg><Text style={styles.publicActionText}>Add to Calendar</Text></Pressable>
      </View>:null}
      <EventProgrammeSections event={event} onOpenProgramme={path => void openProgramme(path)} />

      <View style={styles.engageSection}>
        <SectionHeading title="Join the experience"/>
        <View style={[styles.socialButtons, stackSocial && styles.socialButtonsStacked]}>
          <SocialShortcut title="Group meetings" detail="Camera, mic & live rooms" kind="event" stacked={stackSocial}
            accessibilityLabel="Open this event's group meeting and device permissions"
            onPress={()=>navigation.navigate('MeetingAccess',{eventId:event.id})}/>
          <SocialShortcut title="Conversations" detail="Discuss with your community" kind="organizer" stacked={stackSocial}
            accessibilityLabel="Open event community discussions and replies"
            onPress={()=>navigation.navigate('EventCommunity',{eventId:event.id,eventTitle:event.title,status:event.status,canManage})}/>
          <SocialShortcut title="Find your people" detail="Opt-in attendee connections" kind="organizer" stacked={stackSocial}
            accessibilityLabel="See private opt-in attendee network for this event"
            onPress={()=>navigation.navigate('EventNetwork',{eventId:event.id,eventTitle:event.title})}/>
          <SocialShortcut title="Awards & voting" detail="Celebrate your favorites" kind="spark" stacked={stackSocial}
            accessibilityLabel="View award nominees and cast a free supporter vote"
            onPress={()=>navigation.navigate('EventCompetitions',{eventId:event.id,eventTitle:event.title})}/>
        </View>
      </View>

      {canManage ? (
        <Pressable
          style={styles.staffButton}
          onPress={() => navigation.navigate('Checkin', { eventId: event.id })}
          accessibilityRole="button"
          accessibilityLabel="Open check-in scanner for this event"
        >
          <Text style={styles.staffButtonText}>Open check-in scanner (staff)</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  )
}

type SocialShortcutKind='event'|'organizer'|'spark'
function SocialShortcut({title,detail,kind,accessibilityLabel,onPress,stacked=false}:{
  title:string;detail:string;kind:SocialShortcutKind;stacked?:boolean;accessibilityLabel:string;onPress:()=>void
}){
 const styles=useAdaptiveStyles(baseStyles)

  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
    style={({pressed})=>[styles.socialTile,stacked&&styles.socialTileStacked,pressed&&{opacity:.8}]}>
    <View style={styles.socialTileTop}><TileGlyph kind={kind} size={45}/><Text style={styles.socialTileArrow}>↗</Text></View>
    <Text style={styles.socialTileTitle}>{title}</Text>
    <Text style={styles.socialTileDetail}>{detail}</Text>
  </Pressable>
}

function TicketTypeRow({ticketType,qty,onDecrement,onIncrement}:{ticketType:TicketType;qty:number;onDecrement:()=>void;onIncrement:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)

  const price=ticketType.priceMinor===0?'Free':formatMinor(ticketType.priceMinor,ticketType.currency)
  const remaining=ticketType.quota>0?ticketType.quota-ticketType.soldCount-ticketType.reservedCount:null
  const limit=Math.max(1,ticketType.perBuyerLimit)
  const cannotAdd=qty>=limit||(remaining!==null&&qty>=remaining)
  return <View style={styles.ticketRow}>
    <View style={styles.ticketMain}>
      <TileGlyph kind="ticket" size={48}/>
      <View style={styles.ticketInfo}>
        <Text style={styles.ticketName}>{ticketType.name}</Text>
        {ticketType.description?<Text style={styles.ticketDescription}>{ticketType.description}</Text>:null}
      </View>
      
    </View>
    <View style={styles.ticketBottom}>
      <View style={styles.ticketPriceBlock}>
        <Text style={styles.ticketPrice}>{price}</Text>
        {remaining!==null&&remaining<=10?<Text style={styles.ticketLowStock}>Only {Math.max(0,remaining)} left</Text>:<Text style={styles.ticketUnit}>per pass</Text>}
      </View>
      <View style={styles.qtyControls}>
        <Pressable style={[styles.qtyButton,qty===0&&styles.qtyDisabled]} onPress={onDecrement}
          disabled={qty===0} accessibilityRole="button" accessibilityLabel={'Remove one '+ticketType.name}>
          <Text style={styles.qtyButtonText}>−</Text>
        </Pressable>
        <Text style={styles.qtyValue} accessibilityLabel={'Selected quantity '+qty}>{qty}</Text>
        <Pressable style={[styles.qtyButton,cannotAdd&&styles.qtyDisabled]} onPress={onIncrement}
          disabled={cannotAdd} accessibilityRole="button" accessibilityLabel={'Add one '+ticketType.name}>
          <Text style={styles.qtyButtonText}>+</Text>
        </Pressable>
      </View>
    </View>
  </View>
}

const baseStyles=StyleSheet.create({
  screen:{backgroundColor:mobileDesign.canvas,flex:1},content:{paddingHorizontal:10,paddingTop:8,paddingBottom:24},
  center:{flex:1,alignItems:'center',justifyContent:'center',padding:24,backgroundColor:mobileDesign.canvas},
  coverShell:{aspectRatio:16/9,maxHeight:220,borderRadius:12,backgroundColor:mobileDesign.forestDeep,overflow:'hidden',position:'relative',
    shadowColor:mobileDesign.shadow,shadowOpacity:.13,shadowRadius:20,shadowOffset:{width:0,height:10},elevation:5},
  cover:{width:'100%',height:'100%'},coverPlaceholder:{alignItems:'center',justifyContent:'center',padding:12,overflow:'hidden'},
  coverPlaceholderText:{color:'#fff',fontSize:24,lineHeight:32,fontWeight:'700',textAlign:'center',letterSpacing:-.7},
  coverRibbon:{position:'absolute',top:15,left:15,backgroundColor:'#102637bb',borderRadius:13,paddingVertical:9,paddingHorizontal:12,borderWidth:1,borderColor:'#ffffff66'},
  coverRibbonText:{fontSize:14,color:'#fff',fontWeight:'700',letterSpacing:.9},
  coverCaption:{position:'absolute',bottom:15,right:15,backgroundColor:'#102637b0',paddingVertical:9,paddingHorizontal:12,borderRadius:12},
  coverCaptionText:{fontSize:14,color:'#e6f9eb',fontWeight:'700',letterSpacing:1},
  eventHeading:{marginTop:10},eventBadges:{flexDirection:'row',flexWrap:'wrap',gap:8},
  statusBadge:{backgroundColor:mobileDesign.mintSoft,borderRadius:12,paddingHorizontal:9,paddingVertical:5},
  statusBadgeText:{fontSize:11,fontWeight:'700',color:mobileDesign.emerald,letterSpacing:.4},
  modeBadge:{backgroundColor:'#eff2f8',borderRadius:9,paddingHorizontal:9,paddingVertical:5},
  modeBadgeText:{fontSize:11,fontWeight:'700',color:mobileDesign.inkMuted,letterSpacing:.3},
  title:{marginTop:6,fontSize:22,lineHeight:28,fontWeight:'700',color:mobileDesign.ink,letterSpacing:-1},
  publicAction:{flexGrow:1,minHeight:44,flexDirection:'row',gap:7,justifyContent:'center',alignItems:'center',paddingHorizontal:12,paddingVertical:8,borderRadius:10,borderWidth:1,borderColor:mobileDesign.border,backgroundColor:mobileDesign.mintSoft},publicActionText:{fontSize:13,fontWeight:'700',color:mobileDesign.emerald},
  eventOrganizer:{marginTop:7,fontSize:13,color:mobileDesign.inkMuted,lineHeight:19},organizerName:{fontWeight:'700',color:mobileDesign.emerald},
  infoCard:{marginTop:10,backgroundColor:'#fff',borderRadius:12,paddingHorizontal:10,paddingVertical:6,borderWidth:1,borderColor:mobileDesign.border,
    shadowColor:mobileDesign.shadow,shadowOpacity:.04,shadowRadius:13,shadowOffset:{width:0,height:7},elevation:2},
  infoRow:{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:5},
  infoIcon:{width:28,fontSize:20,fontWeight:'700',color:mobileDesign.emerald,textAlign:'center'},
  infoBody:{flex:1,minWidth:0,gap:2},infoLabel:{fontSize:11,color:mobileDesign.inkMuted,fontWeight:'700',letterSpacing:.3},
  infoValue:{fontSize:14,color:mobileDesign.ink,fontWeight:'700',lineHeight:20},infoSub:{fontSize:12,color:mobileDesign.inkMuted,lineHeight:18},
  infoDivider:{height:1,backgroundColor:mobileDesign.border},
  meta:{marginTop:4,color:mobileDesign.inkMuted,fontSize:14},
  summary:{marginTop:16,color:mobileDesign.ink,fontSize:14,lineHeight:21,fontWeight:'600'},
  description:{marginTop:8,color:mobileDesign.inkMuted,fontSize:14,lineHeight:21},
  engageSection:{marginTop:16},socialButtons:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8},
  socialTile:{width:'48%',padding:8,minHeight:88,backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:18,
    shadowColor:mobileDesign.shadow,shadowOpacity:.05,shadowRadius:12,shadowOffset:{width:0,height:6},elevation:2},
  socialButtonsStacked:{flexDirection:'column'},socialTileStacked:{width:'100%',minHeight:0},
  socialTileTop:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',marginBottom:9},socialTileArrow:{fontSize:20,color:mobileDesign.emerald,fontWeight:'700'},
  socialTileTitle:{fontSize:14,lineHeight:20,fontWeight:'700',color:mobileDesign.ink},
  socialTileDetail:{fontSize:12,lineHeight:18,color:mobileDesign.inkMuted,marginTop:6},
  ticketsHeading:{marginTop:16},sectionTitle:{fontSize:18,fontWeight:'700',color:mobileDesign.ink},
  ticketRow:{backgroundColor:'#fff',borderWidth:1,borderColor:mobileDesign.border,borderRadius:12,padding:10,marginBottom:8,
    shadowColor:mobileDesign.shadow,shadowOpacity:.045,shadowRadius:12,shadowOffset:{width:0,height:7},elevation:1},
  ticketMain:{flexDirection:'row',alignItems:'flex-start',gap:8},ticketInfo:{flex:1,minWidth:0},
  ticketName:{fontSize:15,fontWeight:'700',color:mobileDesign.ink,lineHeight:21},ticketDescription:{fontSize:13,lineHeight:19,color:mobileDesign.inkMuted,marginTop:5},
  ticketTypeBadge:{backgroundColor:mobileDesign.mintSoft,paddingHorizontal:9,paddingVertical:6,borderRadius:10},
  ticketTypeBadgeText:{fontSize:14,color:mobileDesign.emerald,fontWeight:'700',letterSpacing:.4},
  ticketBottom:{flexWrap:'wrap',marginTop:10,paddingTop:8,borderTopWidth:1,borderTopColor:mobileDesign.border,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  ticketPriceBlock:{flex:1},ticketPrice:{fontSize:18,fontWeight:'700',color:mobileDesign.emerald},ticketLowStock:{fontSize:12,fontWeight:'800',color:'#b25a24',marginTop:3},
  ticketUnit:{fontSize:12,color:mobileDesign.inkMuted,marginTop:3},
  qtyControls:{flexDirection:'row',alignItems:'center',gap:5},
  qtyButton:{width:48,height:48,borderRadius:14,backgroundColor:mobileDesign.mintSoft,borderWidth:1,borderColor:'#c6e6da',alignItems:'center',justifyContent:'center'},
  qtyDisabled:{opacity:.45},qtyButtonText:{fontSize:23,color:mobileDesign.emerald,fontWeight:'800'},
  qtyValue:{minWidth:31,fontSize:16,fontWeight:'700',color:mobileDesign.ink,textAlign:'center'},
  totalSummary:{backgroundColor:'#fff',borderRadius:12,padding:10,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderWidth:1,borderColor:mobileDesign.border,marginTop:9},
  totalSummaryText:{fontSize:14,color:mobileDesign.inkMuted,fontWeight:'700'},totalSummaryAmount:{fontSize:16,fontWeight:'700',color:mobileDesign.ink},
  buyButton:{backgroundColor:mobileDesign.emerald,borderRadius:10,minHeight:48,paddingHorizontal:15,alignItems:'center',justifyContent:'center',marginTop:17},
  buyButtonDisabled:{opacity:.52},buyButtonText:{fontWeight:'600',fontSize:14,color:'#fff'},
  staffButton:{marginTop:20,borderWidth:1,borderColor:'#c4e2d5',borderRadius:15,padding:14,alignItems:'center',backgroundColor:mobileDesign.mintSoft},
  staffButtonText:{fontWeight:'700',fontSize:14,color:mobileDesign.emerald},
  footnote:{marginTop:10,fontSize:12,color:mobileDesign.inkMuted,lineHeight:18,textAlign:'center',marginHorizontal:6},
  errorTitle:{fontSize:19,fontWeight:'700',color:mobileDesign.ink,marginBottom:11},muted:{fontSize:14,color:mobileDesign.inkMuted,lineHeight:21},
  mutedCenter:{fontSize:14,color:mobileDesign.inkMuted,textAlign:'center',lineHeight:21},
  retryButton:{marginTop:20,backgroundColor:mobileDesign.emerald,borderRadius:15,paddingHorizontal:24,minHeight:48,justifyContent:'center'},retryButtonText:{color:'#fff',fontWeight:'700'},
})
