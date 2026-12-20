import {DateField} from '../ui/DateField'
import {QR_ARTWORK_FRACTION,ticketArtworkPath} from '../lib/ticket-artwork'
import {ThemeToggle} from '../components/ThemeToggle'
import {useAppearance} from '../ui/AppearanceProvider'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/**
 * My tickets & orders — offline wallet + order history.
 *
 * Tickets: GET /api/v1/tickets, then GET /api/v1/tickets/{id} for the QR.
 * Each row opens a TicketQrModal that fetches the server payload for that
 * ticket. The server returns `qrPayload` ("IEVX1.<ticketId>.<hmac>" — no
 * personal data inside the QR) plus a server-rendered `qrSvg`. On mobile we
 * render the QR natively from `qrPayload` with react-native-qrcode-svg
 * (backed by react-native-svg), which keeps the credential identical to the
 * one the venue scanners verify server-side (HMAC checked at scan time).
 *
 * Offline wallet (round 30 — mobile mirror of the web's ticket-cache):
 * the ticket list is cached on every successful load, and each opened QR
 * detail is cached the moment it is fetched. When the API is unreachable
 * (NETWORK error) the cached wallet renders instead of a dead error screen —
 * labelled with the time it was saved, exactly like the web portal. Sign-out
 * clears the wallet: credentials do not outlive the session.
 *
 * Orders: GET /api/v1/orders — the signed-in user's order history (reference,
 * status, total, event). Online-only by design: tickets are the door
 * credential and deserve offline resilience; order history is a convenience
 * view that can honestly fail with a retry.
 *
 * `orderRef` route param: set by the ieventplux://order/{ref} deep link return
 * from hosted checkout. It only surfaces a banner + refresh — tickets appear
 * once the server confirms payment via provider callbacks (never client-side).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  ScrollView,
  Share,
  TextInput,
  useWindowDimensions,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import {
  ApiClientError,
  absoluteUrl,
  api,
  formatDateTime,
  formatMinor,
  formatDate,
  type OrderSummary,
  type TicketDetail,
  type TicketSummary,
} from '../api/client'
import {
  cacheTicketDetail,
  cacheTicketList,
  readCachedTicketDetail,
  readCachedTicketList,
  ticketWalletScope,
  isTicketWalletScope,
} from '../lib/ticket-wallet'
import { theme } from '../theme'
import {ticketClaimLink,ticketTransferTokenFromInput} from '../lib/ticket-transfer-link'
import {SelectField} from '../ui/SelectField'
import {appendTicketPage} from '../lib/ticket-page'
import {effectiveTicketStatus,ticketStatusLabel,emptyTicketFilter,ticketFilterParams,ticketFilterBounds,matchesTicketFilter,ticketFilterStatuses,type TicketFilter} from '../lib/ticket-lifecycle'
import {nextOrderCursor} from '../lib/order-history'
import { PremiumBackdrop, TileGlyph, mobileDesign } from '../ui/PremiumUI'
import { useSession } from '../store/session'
import type { MyTicketsScreenProps } from '../navigation'

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: TicketSummary[] }
  | { status: 'offline-cache'; items: TicketSummary[]; savedAt: string }

type OrdersState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: OrderSummary[] }

type Segment = 'tickets' | 'orders'

const STATUS_COLORS: Record<string, string> = {
  VALID: theme.colors.success,
  CHECKED_IN: theme.colors.textMuted,
  EXPIRED: theme.colors.danger,
  CANCELLED: theme.colors.danger,
  POSTPONED: theme.colors.warning,
  REFUNDED: theme.colors.danger,
  REVOKED: theme.colors.danger,
  TRANSFERRED: theme.colors.textMuted,
}

const ORDER_STATUS_COLORS: Record<string, string> = {
  PAID: theme.colors.success,
  PENDING: theme.colors.warning,
  CANCELLED: theme.colors.textMuted,
  REFUND_PENDING: theme.colors.warning,
  REFUNDED: theme.colors.danger,
  EXPIRED: theme.colors.textMuted,
}

export default function MyTicketsScreen(props:MyTicketsScreenProps){
 const {status,user}=useSession()
 const styles=useAdaptiveStyles(baseStyles)
 if(status!=='authenticated'||!user?.id)return <View style={styles.center}><Text style={styles.mutedCenter}>{status==='restoring'?'Restoring your session…':'Sign in to access your tickets.'}</Text>{status!=='restoring'?<Pressable style={styles.retryButton} onPress={()=>props.navigation.navigate('Login',{returnTo:'MyTickets'})} accessibilityRole="button"><Text style={styles.retryButtonText}>Sign in</Text></Pressable>:null}</View>
 const ref=props.route.params?.receiptRef
 if(ref)return <PrivateOrderReceipt key={user.id+':'+ref} reference={ref} owner={user.id} onBack={()=>props.navigation.setParams({receiptRef:undefined,segment:'orders',orderRef:undefined})}/>
 return <AccountTicketWallet key={user.id} owner={user.id} {...props}/>
}
function PrivateOrderReceipt({reference,owner,onBack}:{reference:string;owner:string;onBack:()=>void}){
 const styles=useAdaptiveStyles(baseStyles)
 const [state,setState]=useState<{status:'loading'}|{status:'error';message:string}|{status:'ready';order:Awaited<ReturnType<typeof api.orders.receipt>>['order']}>({status:'loading'})
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  const controller=new AbortController(),scope=ticketWalletScope(owner)
  setState({status:'loading'})
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(reference)){setState({status:'error',message:'Invalid order reference.'});return}
  void api.orders.receipt(reference,owner,controller.signal).then(({order})=>{
   if(controller.signal.aborted||!isTicketWalletScope(owner,scope))return
   if(order?.reference!==reference)throw Error('Order receipt not confirmed.')
   setState({status:'ready',order})
  }).catch(err=>{
   if(!controller.signal.aborted&&isTicketWalletScope(owner,scope))setState({status:'error',message:err instanceof Error?err.message:'Could not load the receipt.'})
  })
  return()=>controller.abort()
 },[reference,owner,attempt])
 return <ScrollView style={styles.screen} contentContainerStyle={styles.listContent}>
  <Pressable accessibilityRole="button" onPress={onBack} style={[styles.retryButton,{marginBottom:10}]}><Text style={styles.retryButtonText}>All orders</Text></Pressable>
  <Text style={styles.cardTitle}>Private order receipt</Text>
  {state.status==='loading'?<ActivityIndicator color={theme.colors.primary}/>:state.status==='error'?<View style={styles.card}><Text accessibilityRole="alert" style={styles.mutedCenter}>{state.message}</Text><Pressable accessibilityRole="button" style={styles.retryButton} onPress={()=>setAttempt(v=>v+1)}><Text style={styles.retryButtonText}>Retry receipt</Text></Pressable></View>:<>
    <OrderRow order={state.order}/>
    {state.order.refundCases?.map(refund=><View key={refund.id} style={styles.card}><Text style={styles.cardTitle}>Refund · {refund.status.replaceAll('_',' ')}</Text><Text style={styles.cardMeta}>{formatMinor(refund.amountMinor,state.order.currency)}</Text></View>)}
    <Text style={styles.cardMeta}>Status is verified by the server. A refund request or approval does not prove funds have been returned.</Text>
    <Pressable accessibilityRole="button" style={styles.retryButton} onPress={()=>setAttempt(v=>v+1)}><Text style={styles.retryButtonText}>Refresh receipt</Text></Pressable>
  </>}
 </ScrollView>
}
function AccountTicketWallet({ navigation, route,owner }: MyTicketsScreenProps&{owner:string}) {
 const styles=useAdaptiveStyles(baseStyles)
 const {dark}=useAppearance()
  const { signOut } = useSession()
  const orderRef = route.params?.orderRef
  const [segment, setSegment] = useState<Segment>(route.params?.segment ?? 'tickets')
  useEffect(()=>{if(route.params?.segment)setSegment(route.params.segment)},[route.params?.segment])
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [orders, setOrders] = useState<OrdersState>({ status: 'loading' })
  const [orderCursor,setOrderCursor]=useState<string|null>(null),[orderBusy,setOrderBusy]=useState(false),[orderError,setOrderError]=useState(''),[orderPaging,setOrderPaging]=useState(true)
  const orderLock=useRef(false)
  const [refreshing, setRefreshing] = useState(false)
  const [page,setPage]=useState(1),[hasMore,setHasMore]=useState(false),[pageError,setPageError]=useState('')
  const [listBusy,setListBusy]=useState(false)
  const listLock=useRef(false)
  const [claimOpen,setClaimOpen]=useState(false)
  const [filter,setFilter]=useState<TicketFilter>(emptyTicketFilter),[filterError,setFilterError]=useState(''),[filterOpen,setFilterOpen]=useState(false)
  const activeFilter=useRef<TicketFilter>(emptyTicketFilter)
  const [clock,setClock]=useState(Date.now())
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),30000);return()=>clearInterval(timer)},[])
  const [qrTicketId, setQrTicketId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if(listLock.current)return
    listLock.current=true;setListBusy(true);setPageError('')
    const scope=ticketWalletScope(owner)
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }))
    try {
      const query=ticketFilterParams(activeFilter.current)
      const page = await api.tickets.list(1,query)
      if(!isTicketWalletScope(owner,scope))return
      if(!query)await cacheTicketList(owner,scope,page.items)
      if(!isTicketWalletScope(owner,scope))return
      setPage(page.page);setHasMore(page.hasMore)
      setState(page.items.length === 0 ? { status: 'empty' } : { status: 'ready', items: page.items })
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'NETWORK') {
        // Offline fallback — the cached wallet keeps the door credential alive.
        const cached = await readCachedTicketList(owner,scope)
        if(!isTicketWalletScope(owner,scope))return
        if (cached && cached.rows.length > 0) {
          setHasMore(false)
          setState({ status: 'offline-cache', items: cached.rows.filter(t=>matchesTicketFilter(t,activeFilter.current)), savedAt: cached.savedAt })
          return
        }
      }
      setState({
        status: 'error',
        message: err instanceof ApiClientError ? err.message : 'Could not load your tickets.',
      })
    }finally{listLock.current=false;setListBusy(false)}
  }, [owner])

  useEffect(() => {
    void load()
  }, [load])

  const loadOrders = useCallback(async (before:string|null=null) => {
    if(orderLock.current)return
    orderLock.current=true;setOrderBusy(true);setOrderError('')
    const scope=ticketWalletScope(owner)
    try {
      const res = await api.orders.list(owner,before)
      if(!isTicketWalletScope(owner,scope))return
      const next=nextOrderCursor(res,before)
      setOrderCursor(next);setOrderPaging(typeof res.hasMore==='boolean')
      setOrders(prev=>{
       const items=before&&prev.status==='ready'?appendTicketPage(prev.items,res.items):res.items
       return items.length?{status:'ready',items}:{status:'empty'}
      })
    } catch (err) {
      if(!isTicketWalletScope(owner,scope))return
      const message=err instanceof Error?err.message:'Could not load your orders.'
      if(before)setOrderError(message)
      else{setOrderCursor(null);setOrders({status:'error',message})}
    }finally{orderLock.current=false;if(isTicketWalletScope(owner,scope))setOrderBusy(false)}
  }, [owner])

  useEffect(() => {
    if (segment === 'orders' && orders.status === 'loading') void loadOrders()
  }, [segment, orders.status, loadOrders])

  // Deep-link payment return: give the server a moment to process the provider
  // callback, then refresh. (Honest limitation: this is a pragmatic single-shot
  // retry, not a robust poll — see README "What remains".)
  useEffect(() => {
    if (!orderRef) return
    const timer = setTimeout(() => void load(), 4000)
    return () => clearTimeout(timer)
  }, [orderRef, load])

  const loadMore=async()=>{
    if(listLock.current||!hasMore||state.status!=='ready')return
    const scope=ticketWalletScope(owner),nextPage=page+1
    listLock.current=true;setListBusy(true);setPageError('')
    try{
      const query=ticketFilterParams(activeFilter.current)
      const result=await api.tickets.list(nextPage,query)
      if(!isTicketWalletScope(owner,scope))return
      if(result.page!==nextPage)throw Error('Unexpected ticket page. Refresh the wallet.')
      const items=appendTicketPage(state.items,result.items)
      if(!query)await cacheTicketList(owner,scope,items)
      if(!isTicketWalletScope(owner,scope))return
      setState({status:'ready',items});setPage(nextPage);setHasMore(result.hasMore)
    }catch(e){if(isTicketWalletScope(owner,scope))setPageError(e instanceof Error?e.message:'Unable to load more tickets.')}
    finally{listLock.current=false;setListBusy(false)}
  }
  const refresh = useCallback(async () => {
    setRefreshing(true)
    try{await load();if(segment==='orders')await loadOrders()}
    finally{setRefreshing(false)}
  }, [segment,load,loadOrders])

  const handleSignOut = async () => {
    await signOut()
    navigation.reset({ index: 0, routes: [{ name: 'Discover' }] })
  }

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{flexDirection:"row",alignItems:"center",gap:4}}><ThemeToggle inverted={dark}/><Pressable style={{minHeight:44,justifyContent:"center"}} onPress={() => void handleSignOut()} accessibilityRole="button" accessibilityLabel="Sign out">
          <Text style={styles.returnBannerAction}>Sign out</Text>
        </Pressable></View>
      ),
    })
    // handleSignOut captures navigation+signOut; both are stable enough here.
  }, [navigation, signOut,dark,styles])

  const applyFilters=(next:TicketFilter)=>{
   if(listLock.current)return
   try{ticketFilterBounds(next);activeFilter.current=next;setFilter(next);setFilterError('');setFilterOpen(false);void load()}catch(e){setFilterError(e instanceof Error?e.message:'Invalid filters')}
  }
  const setField=(field:keyof TicketFilter,value:string)=>setFilter(previous=>({...previous,[field]:value}))
  const isOfflineCache = state.status === 'offline-cache'

  return (
    <View style={styles.screen}>
      <View style={styles.walletHero}>
        <PremiumBackdrop mode="midnight"/>
        <Text style={styles.walletTitle}>My tickets</Text>
        <Text style={styles.walletDescription}>Passes, QR codes and orders</Text>
      </View>
      {orderRef ? (
        <View style={styles.returnBanner}>
          <Text style={styles.returnBannerText}>
            Payment return for order {orderRef} — tickets appear once payment is confirmed
            server-side. This screen refreshes automatically a few seconds after return.
          </Text>
          <Pressable onPress={() => void refresh()} accessibilityRole="button" accessibilityLabel="Refresh tickets now">
            <Text style={styles.returnBannerAction}>Refresh now</Text>
          </Pressable>
        </View>
      ) : null}

      {isOfflineCache && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>
            Offline — showing your saved wallet (saved {formatDateTime((state as { savedAt: string }).savedAt)}). QR
            codes you opened before may be available; admission is subject to verification at the door. Pull to refresh when back online.
          </Text>
        </View>
      )}

      <View style={styles.segmentRow} accessibilityRole="tablist">
        <Pressable
          style={[styles.segment, segment === 'tickets' && styles.segmentActive]}
          onPress={() => setSegment('tickets')}
          accessibilityRole="tab"
          accessibilityLabel="Tickets"
          accessibilityState={{ selected: segment === 'tickets' }}
        >
          <Text style={[styles.segmentText, segment === 'tickets' && styles.segmentTextActive]}>Tickets</Text>
        </Pressable>
        <Pressable
          style={[styles.segment, segment === 'orders' && styles.segmentActive]}
          onPress={() => setSegment('orders')}
          accessibilityRole="tab"
          accessibilityLabel="Orders"
          accessibilityState={{ selected: segment === 'orders' }}
        >
          <Text style={[styles.segmentText, segment === 'orders' && styles.segmentTextActive]}>Orders</Text>
        </Pressable>
      </View>

      {segment==='tickets'?<View style={{paddingHorizontal:14,paddingVertical:6,gap:6}}>
        <Pressable style={styles.retryButton} accessibilityRole="button" onPress={()=>setFilterOpen(v=>!v)}><Text style={styles.retryButtonText}>{filterOpen?'Hide filters':'Filter tickets'}{ticketFilterParams(activeFilter.current)?' · Active':''}</Text></Pressable>
        {filterOpen?<View style={styles.card}>
          <TextInput style={{borderWidth:1,borderColor:theme.colors.border,borderRadius:10,padding:10,color:styles.cardTitle.color}} placeholder="Event name" placeholderTextColor={styles.cardMeta.color} accessibilityLabel="Event name" value={filter.query} maxLength={100} onChangeText={v=>setField('query',v)}/>
          <SelectField label="Ticket status" value={filter.status} onChange={v=>setField('status',v)} options={[{value:'',label:'All statuses'},...ticketFilterStatuses.map(v=>({value:v,label:ticketStatusLabel(v)}))]}/>
          <View style={{flexDirection:'row',gap:8}}>
            <TextInput style={{flex:1,borderWidth:1,borderColor:theme.colors.border,borderRadius:10,padding:10,color:styles.cardTitle.color}} placeholder="Year (YYYY)" placeholderTextColor={styles.cardMeta.color} accessibilityLabel="Year" keyboardType="number-pad" maxLength={4} value={filter.year} onChangeText={v=>setField('year',v)}/>
            <TextInput style={{flex:1,borderWidth:1,borderColor:theme.colors.border,borderRadius:10,padding:10,color:styles.cardTitle.color}} placeholder="Month (MM)" placeholderTextColor={styles.cardMeta.color} accessibilityLabel="Month" keyboardType="number-pad" maxLength={2} value={filter.month} onChangeText={v=>setField('month',v)}/>
          </View>
          {(['from','to'] as const).map(field=><DateField key={field} label={field==='from'?'From date':'To date'} value={filter[field]} onChange={v=>setField(field,v)} optional/>)}
          <Text style={styles.cardMeta}>Event start dates in UTC. Select a year before a month.</Text>
          {filterError?<Text accessibilityRole="alert" style={styles.cardMeta}>{filterError}</Text>:null}
          <View style={{flexDirection:'row',gap:8}}><Pressable disabled={listBusy} style={styles.retryButton} onPress={()=>applyFilters(filter)}><Text style={styles.retryButtonText}>Apply filters</Text></Pressable><Pressable disabled={listBusy} style={styles.retryButton} onPress={()=>applyFilters({...emptyTicketFilter})}><Text style={styles.retryButtonText}>Clear</Text></Pressable></View>
        </View>:null}
      </View>:null}
      {segment==='tickets'?<Pressable style={styles.claimLink} accessibilityRole="button" onPress={()=>setClaimOpen(true)}><Text style={styles.claimLinkText}>Receive a transferred ticket</Text></Pressable>:null}
      {segment === 'tickets' ? (
        state.status === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : state.status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.errorTitle}>Couldn't load tickets</Text>
            <Text style={styles.mutedCenter}>{state.message}</Text>
            <Pressable style={styles.retryButton} onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Retry loading tickets">
              <Text style={styles.retryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : state.status === 'empty' ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>{ticketFilterParams(activeFilter.current)?'No matching tickets':'No tickets yet'}</Text>
            <Text style={styles.mutedCenter}>
              Book your first experience to keep your event passes here.
            </Text>
            <Pressable style={styles.retryButton} accessibilityRole="button" accessibilityLabel="Find events" onPress={() => navigation.navigate('Discover')}><Text style={styles.retryButtonText}>Find an event</Text></Pressable>
          </View>
        ) : (
          <FlatList<TicketSummary>
            style={styles.list}
            contentContainerStyle={styles.listContent}
            data={state.items}
            keyExtractor={(item) => item.id}
            extraData={clock}
            ListEmptyComponent={<Text style={styles.mutedCenter}>No matching saved tickets.</Text>}
            renderItem={({ item }) => (
              <TicketRow ticket={item} onPress={() => setQrTicketId(item.id)} offline={isOfflineCache} clock={clock} />
            )}
            ListFooterComponent={state.status==='ready'&&hasMore?<View style={{padding:8,alignItems:'center'}}>
              {pageError?<Text style={styles.mutedCenter} accessibilityRole="alert">{pageError}</Text>:null}
              <Pressable accessibilityRole="button" disabled={listBusy} onPress={()=>void loadMore()} style={styles.retryButton}><Text style={styles.retryButtonText}>{listBusy?'Loading…':pageError?'Retry loading tickets':'Load more tickets'}</Text></Pressable>
            </View>:null}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.colors.primary} />
            }
          />
        )
      ) : orders.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : orders.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Couldn't load orders</Text>
          <Text style={styles.mutedCenter}>{orders.message}</Text>
          <Pressable style={styles.retryButton} onPress={() => void loadOrders()} accessibilityRole="button" accessibilityLabel="Retry loading orders">
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : orders.status === 'empty' ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No orders yet</Text>
          <Text style={styles.mutedCenter}>Orders you place — free RSVPs or paid checkouts — appear here.</Text>
        </View>
      ) : (
        <FlatList<OrderSummary>
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={orders.items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={'View receipt '+item.reference} onPress={()=>navigation.setParams({receiptRef:item.reference,segment:'orders',orderRef:undefined})}><OrderRow order={item}/></Pressable>}
          ListFooterComponent={<View style={{gap:8,padding:8}}>
            {orderError?<Text accessibilityRole="alert" style={styles.mutedCenter}>{orderError}</Text>:null}
            {orderCursor?<Pressable accessibilityRole="button" disabled={orderBusy} style={styles.retryButton} onPress={()=>void loadOrders(orderCursor)}><Text style={styles.retryButtonText}>{orderBusy?'Loading…':orderError?'Retry older orders':'Load older orders'}</Text></Pressable>:null}
            {!orderPaging?<Text style={styles.cardMeta}>Older orders require the updated server.</Text>:null}
          </View>}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.colors.primary} />
          }
        />
      )}

      {claimOpen?<TicketClaimModal owner={owner} onClose={()=>setClaimOpen(false)} onClaimed={()=>{setClaimOpen(false);void load()}}/>:null}
      <TicketQrModal key={qrTicketId??"closed"} owner={owner} ticketId={qrTicketId} onClose={() => setQrTicketId(null)} />
    </View>
  )
}

function TicketRow({ ticket, onPress, offline,clock }: { ticket: TicketSummary; onPress: () => void; offline: boolean;clock:number }) {
 const styles=useAdaptiveStyles(baseStyles)
  const status=effectiveTicketStatus(ticket,clock)
  if(ticket.historyOnly)return <View style={styles.card}><View style={styles.cardTop}><View style={styles.cardTitleBlock}><Text style={styles.cardTitle}>{ticket.event.title}</Text><Text style={styles.cardMeta}>{formatDate(ticket.event.startsAt)} · {ticket.ticketType.name}</Text><Text style={styles.cardMeta}>Transferred{ticket.transferredAt?' · '+formatDateTime(ticket.transferredAt):''} · Not valid for admission</Text></View><View style={styles.statusChip}><Text style={styles.statusText}>Transferred</Text></View></View></View>
  const statusColor = STATUS_COLORS[status] ?? theme.colors.textMuted
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Show QR for ticket ${ticket.code}`}
    >
      <View style={styles.cardTop}>
        <View style={styles.ticketGlyph}><TileGlyph kind="ticket" size={38}/></View>
        <View style={styles.cardTitleBlock}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {ticket.event.title}
          </Text>
          <Text style={styles.cardMeta}>
            {formatDate(ticket.event.startsAt)} · {ticket.ticketType.name}
          </Text>
          <Text style={styles.cardMeta} numberOfLines={1}>
            {ticket.event.venue ? `${ticket.event.venue.name} · ` : ''}
            {ticket.event.org.name}
          </Text>
        </View>
        <View style={[styles.statusChip, { borderColor: statusColor }]}>
          <Text style={[styles.statusText, { color: statusColor }]}>{ticketStatusLabel(status)}</Text>
        </View>
      </View>
      <View style={styles.ticketStub}>
        <View style={styles.ticketCodeBlock}><Text style={styles.ticketCodeLabel}>ENTRY CODE</Text><Text style={styles.cardCode} selectable>{ticket.code}</Text></View>
        <View style={styles.ticketQrAction}><Text style={styles.ticketQrIcon}>▦</Text><Text style={styles.cardHint}>{status==='VALID'?(offline ? 'Saved QR' : 'Show QR'):'View details'}</Text></View>
      </View>
    </Pressable>
  )
}

function OrderRow({ order }: { order: OrderSummary }) {
 const styles=useAdaptiveStyles(baseStyles)
  const statusColor = ORDER_STATUS_COLORS[order.status] ?? theme.colors.textMuted
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.cardTitleBlock}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {order.event.title}
          </Text>
          <Text style={styles.cardMeta}>
            {formatDate(order.event.startsAt)} · {order.items.map((i) => i.ticketType.name).join(', ')}
          </Text>
        </View>
        <View style={[styles.statusChip, { borderColor: statusColor }]}>
          <Text style={[styles.statusText, { color: statusColor }]}>{order.status.replace('_', ' ')}</Text>
        </View>
      </View>
      <Text style={styles.cardCode}>{order.reference}</Text>
      <Text style={styles.cardMeta}>
        {formatMinor(order.totalMinor, order.currency)} · placed {formatDateTime(order.createdAt)}
      </Text>
    </View>
  )
}

/** The recipient controls when the invitation is consumed. */
function TicketClaimModal({owner,onClose,onClaimed}:{owner:string;onClose:()=>void;onClaimed:()=>void}){
 const styles=useAdaptiveStyles(baseStyles),{user}=useSession()
 const [input,setInput]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[done,setDone]=useState(false)
 const active=useRef(false),lock=useRef(false)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 const claim=async()=>{
  if(lock.current||done)return
  const scope=ticketWalletScope(owner),origin=absoluteUrl('/')??'',token=ticketTransferTokenFromInput(input,origin)
  if(!token){setMessage('Paste the original iEventPlux invitation link or transfer code.');return}
  if(!isTicketWalletScope(owner,scope))return
  lock.current=true;setBusy(true);setMessage('')
  try{
   const result=await api.tickets.claim(token,owner)
   if(!active.current||!isTicketWalletScope(owner,scope))return
   if(result.claimed!==true||!result.ticketId)throw Error('The server did not confirm the claim.')
   setInput('');setDone(true)
  }catch(e){if(active.current&&isTicketWalletScope(owner,scope))setMessage(e instanceof Error?e.message:'Could not confirm the claim. Check your wallet before retrying.')}
  finally{lock.current=false;if(active.current)setBusy(false)}
 }
 return <Modal visible transparent animationType="fade" onRequestClose={()=>{if(!busy)(done?onClaimed:onClose)()}}>
  <View style={styles.modalBackdrop}><View style={styles.modalCard}><ScrollView style={{width:'100%'}} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalContent}>
    <Text style={styles.modalTitle}>{done?'Ticket claimed':'Receive a ticket'}</Text>
    {done?<><Text style={styles.modalNote}>Your ticket is now in your account.</Text><Pressable style={styles.modalClose} accessibilityRole="button" onPress={onClaimed}><Text style={styles.modalCloseText}>View my tickets</Text></Pressable></>:<>
     <Text style={styles.modalNote}>You are claiming for {user?.displayName??'your account'}. Only accept a ticket intended for you.</Text>
     <TextInput accessibilityLabel="Ticket transfer link or code" value={input} onChangeText={setInput} editable={!busy} placeholder="Paste invitation link or code" placeholderTextColor={theme.colors.textMuted} autoCapitalize="none" autoCorrect={false} maxLength={512} style={{width:'100%',minHeight:48,borderWidth:1,borderColor:theme.colors.border,borderRadius:10,padding:10,color:theme.colors.text,marginTop:12}}/>
     {message?<Text accessibilityRole="alert" style={styles.modalNote}>{message}</Text>:null}
     <Pressable accessibilityRole="button" disabled={busy||!input.trim()} style={[styles.modalClose,{opacity:busy||!input.trim()?0.6:1}]} onPress={()=>void claim()}><Text style={styles.modalCloseText}>{busy?'Claiming…':'Confirm and claim ticket'}</Text></Pressable>
     <Pressable accessibilityRole="button" disabled={busy} style={{minHeight:44,justifyContent:'center'}} onPress={onClose}><Text style={styles.returnBannerAction}>Cancel</Text></Pressable>
    </>}
  </ScrollView></View></View>
 </Modal>
}

function TicketQrModal({ ticketId, onClose,owner }: { ticketId: string | null; onClose: () => void;owner:string }) {
 const styles=useAdaptiveStyles(baseStyles)
  const [detail, setDetail] = useState<TicketDetail | null>(null)
  const [clock,setClock]=useState(Date.now())
  useEffect(()=>{if(!ticketId)return;setClock(Date.now());const timer=setInterval(()=>setClock(Date.now()),30000);return()=>clearInterval(timer)},[ticketId])
  const [plain,setPlain]=useState(false),[artFailed,setArtFailed]=useState(false)
  const {width,height}=useWindowDimensions()
  const qrSize=Math.min(240,Math.max(120,width-100))
  const [fromCacheAt, setFromCacheAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shareConfirm,setShareConfirm]=useState(false),[shareBusy,setShareBusy]=useState(false),[shareLink,setShareLink]=useState(''),[shareMessage,setShareMessage]=useState('')
  const shareLock=useRef(false),shareActive=useRef(false)
  useEffect(()=>{shareActive.current=true;return()=>{shareActive.current=false}},[])
  const createLink=async()=>{
   if(shareLock.current||!ticketId||detail?.id!==ticketId||effectiveTicketStatus(detail)!=='VALID'||fromCacheAt)return
   const scope=ticketWalletScope(owner)
   if(!isTicketWalletScope(owner,scope))return
   shareLock.current=true;setShareBusy(true);setShareMessage('');setShareLink('')
   try{
    const result=await api.tickets.transfer(ticketId,owner)
    if(!shareActive.current||!isTicketWalletScope(owner,scope))return
    const link=ticketClaimLink(absoluteUrl('/')??'',result.transferToken)
    if(!link)throw Error('Secure transfer link unavailable.')
    setShareLink(link);setShareConfirm(false)
   }catch(e){if(shareActive.current&&isTicketWalletScope(owner,scope))setShareMessage(e instanceof Error?e.message:'Could not create transfer link.')}
   finally{shareLock.current=false;if(shareActive.current)setShareBusy(false)}
  }
  const shareInvitation=async()=>{
   if(!shareLink)return
   try{await Share.share({message:shareLink})}catch{if(shareActive.current)setShareMessage('Sharing is unavailable. Select and copy the link instead.')}
  }

  useEffect(() => {
    setPlain(false);setArtFailed(false)
    if (!ticketId) {
      setDetail(null)
      setFromCacheAt(null)
      setError(null)
      return
    }
    const scope=ticketWalletScope(owner)
    let cancelled = false
    setDetail(null)
    setFromCacheAt(null)
    setError(null)
    api.tickets
      .get(ticketId)
      .then(async (res) => {
        if (cancelled||!isTicketWalletScope(owner,scope)||res.ticket.id!==ticketId) return
        setDetail(res.ticket)
        await cacheTicketDetail(owner,scope,res.ticket)
      })
      .catch(async (err: unknown) => {
        if (cancelled) return
        if (err instanceof ApiClientError && err.code === 'NETWORK') {
          // Offline: the cached QR (if this ticket was opened before) is still
          // the exact credential the venue scanner verifies — labelled saved-at.
          const cached = await readCachedTicketDetail(owner,scope,ticketId)
          if(cancelled||!isTicketWalletScope(owner,scope))return
          if (cached) {
            setDetail(cached.row)
            setFromCacheAt(cached.savedAt)
            return
          }
        }
        setError(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Could not load the ticket QR.')
      })
    return () => {
      cancelled = true
    }
  }, [ticketId,owner])

  if (!ticketId) return null
  const path=ticketArtworkPath(detail?.event.coverImageUrl),art=path?absoluteUrl(path):null

  return (
    <Modal visible transparent animationType="fade" onRequestClose={()=>{if(!shareBusy)onClose()}}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalCard,{maxHeight:height*.86}]}>
          <ScrollView style={{width:'100%'}} contentContainerStyle={styles.modalContent} showsVerticalScrollIndicator>
          {detail ? (
            <>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {detail.event.title}
              </Text>
              <Text style={styles.modalMeta}>
                {formatDateTime(detail.event.startsAt)} · {detail.ticketType.name}
              </Text>
              {effectiveTicketStatus(detail,clock)==='VALID'&&detail.qrPayload?<><View style={[styles.qrBox,{backgroundColor:"#ffffff"}]}>
                {/*
                  QR rendered natively from the server's qrPayload
                  ("IEVX1.<ticketId>.<hmac>"). The server also returns qrSvg —
                  kept in the payload for parity, but react-native-qrcode-svg
                  renders the same credential as the web app.
                */}
                <View style={{width:qrSize,height:qrSize,alignItems:'center',justifyContent:'center'}}>
                  <QRCode value={detail.qrPayload} size={qrSize} ecl="H" quietZone={Math.ceil(qrSize*.1)} color="#101820" backgroundColor="#ffffff" />
                  {art&&!plain&&!artFailed&&<View pointerEvents="none" style={[styles.qrArtwork,{width:qrSize*QR_ARTWORK_FRACTION,height:qrSize*QR_ARTWORK_FRACTION,backgroundColor:"#ffffff"}]}><Image source={{uri:art}} style={{width:'100%',height:'100%'}} resizeMode="cover" onError={()=>setArtFailed(true)}/></View>}
                </View>
              </View>
              {art&&!artFailed&&<Pressable accessibilityRole="button" onPress={()=>setPlain(v=>!v)} style={styles.qrSwitch}><Text style={styles.qrSwitchText}>{plain?'Show event artwork':'Use plain QR for scanning'}</Text></Pressable>}
              <Text style={styles.modalCode} selectable>{detail.code}</Text>
              <Text style={styles.modalPayload} selectable textBreakStrategy="simple">
                {detail.qrPayload}
              </Text></>:<Text style={styles.modalNote}>Not valid for admission.</Text>}
              <Text style={styles.modalNote}>
                {detail.holderName} · {ticketStatusLabel(effectiveTicketStatus(detail,clock))}
                {detail.seatInfo ? ` · ${detail.seatInfo}` : ''}
              </Text>
              {fromCacheAt && (
                <Text style={styles.modalCacheNote}>
                  Offline — QR saved {formatDateTime(fromCacheAt)}. This is the same signed credential
                  the venue scanner verifies; status changes need a connection.
                </Text>
              )}
              {effectiveTicketStatus(detail,clock)==='VALID'&&!fromCacheAt?<View style={{width:'100%',marginTop:12,gap:6}}>
                {shareConfirm?<><Text style={styles.modalNote}>Anyone with this one-time link can claim your ticket. Once claimed, your old entry pass stops working. Creating a new link replaces the previous unused link.</Text>
                 <Pressable style={styles.modalClose} disabled={shareBusy} accessibilityRole="button" onPress={()=>void createLink()}><Text style={styles.modalCloseText}>{shareBusy?'Creating link…':'Confirm and create link'}</Text></Pressable>
                 <Pressable style={{minHeight:44,justifyContent:'center',alignItems:'center'}} disabled={shareBusy} accessibilityRole="button" onPress={()=>setShareConfirm(false)}><Text style={styles.returnBannerAction}>Cancel</Text></Pressable>
                </>:<Pressable style={{minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:10,borderWidth:1,borderColor:theme.colors.border}} accessibilityRole="button" onPress={()=>setShareConfirm(true)}><Text style={styles.returnBannerAction}>{shareLink?'Create replacement link':'Transfer this ticket'}</Text></Pressable>}
                {shareLink?<><Text selectable style={styles.modalPayload}>{shareLink}</Text><Pressable accessibilityRole="button" style={styles.modalClose} onPress={()=>void shareInvitation()}><Text style={styles.modalCloseText}>Share invitation</Text></Pressable></>:null}
                {shareMessage?<Text accessibilityRole="alert" style={styles.modalNote}>{shareMessage}</Text>:null}
              </View>:null}
              <Pressable disabled={shareBusy} style={styles.modalClose} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close ticket QR">
                <Text style={styles.modalCloseText}>Close</Text>
              </Pressable>
            </>
          ) : error ? (
            <>
              <Text style={styles.errorTitle}>Couldn't load the QR</Text>
              <Text style={styles.mutedCenter}>{error}</Text>
              <Pressable style={styles.modalClose} onPress={onClose} accessibilityRole="button">
                <Text style={styles.modalCloseText}>Close</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.modalLoading}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
          )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const baseStyles=StyleSheet.create({
  walletHero: { backgroundColor: '#082e36', overflow:'hidden', paddingHorizontal: 10, paddingTop: 8,paddingBottom:8, marginHorizontal: 10, marginTop: 8, marginBottom: 4, borderRadius: 10 },
  claimLink:{marginHorizontal:10,marginVertical:2,minHeight:44,justifyContent:'center',alignItems:'center'},
  claimLinkText:{fontSize:13,fontWeight:'700',color:theme.colors.primaryDark},
  walletHeroTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  walletHeroIcon:{fontSize:25,color:'#e9d49c'},
  walletHeroMeta:{marginTop:8,flexDirection:'row',flexWrap:'wrap',gap:8},
  walletHeroMetaText:{fontSize:9,color:'#daf6e8',fontWeight:'600',letterSpacing:.7,backgroundColor:'#ffffff1b',overflow:'hidden',borderRadius:10,paddingHorizontal:8,paddingVertical:5},
  walletEyebrow: { color: '#c4f7e4', fontSize: 10, fontWeight:'600', letterSpacing: 1.4, marginBottom: 8 },
  walletTitle: { color: '#fff', fontWeight: '700', fontSize: 19, letterSpacing: -.4 },
  walletDescription: { color: '#e2f4ed', fontSize: 13, lineHeight: 19, marginTop: 4 },
  screen: { flex: 1, backgroundColor: theme.colors.bg },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 10,paddingVertical:8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl },
  headerActionText: { color: '#ffffff', fontWeight: '600', fontSize: 14 },
  segmentRow: { flexDirection: 'row', paddingHorizontal: 10, paddingTop: 6, gap: 6 },
  segment: {
    flex: 1,
    minHeight:44,justifyContent:'center',
    paddingVertical: theme.spacing.xs,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  segmentText: { color: theme.colors.textMuted, fontWeight: '700', fontSize: 13 },
  segmentTextActive: { color: '#ffffff' },
  offlineBanner: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.md,
  },
  offlineBannerText: { color: '#92400e', fontSize: 11 },
  returnBanner: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    margin: theme.spacing.lg,
  },
  returnBannerText: { color: '#065f46', fontSize: 12 },
  returnBannerAction: { color: theme.colors.primaryDark, fontWeight: '700', marginTop: theme.spacing.sm },
  card: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  cardPressed: { opacity: 0.85 },
  cardTop: { flexDirection: 'row', alignItems: 'center',flexWrap:'wrap',gap:8 },
  ticketGlyph:{marginRight:2},
  ticketStub:{marginTop:8,paddingTop:6,borderTopWidth:1,borderTopColor:mobileDesign.border,borderStyle:'dashed',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  ticketCodeBlock:{flex:1},ticketCodeLabel:{fontSize:9,fontWeight:'600',letterSpacing:1,color:mobileDesign.inkSoft},
  ticketQrAction:{minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:13,paddingHorizontal:11,paddingVertical:8,backgroundColor:mobileDesign.mintSoft},
  ticketQrIcon:{fontSize:21,color:mobileDesign.emerald,fontWeight:'600'},
  cardTitleBlock: { flex: 1, paddingRight: theme.spacing.sm },
  cardTitle: { color: theme.colors.text, fontSize: 15, fontWeight: '600',lineHeight:20 },
  cardMeta: { marginTop: theme.spacing.xs, color: theme.colors.textMuted, fontSize: 12 },
  statusChip: {
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
  },
  statusText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  cardCode: { marginTop: 5, color: theme.colors.text, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13,fontWeight:'600' },
  cardHint: { marginTop: 2, color: mobileDesign.emerald, fontSize: 10,fontWeight:'600' },
  retryButton: {
    marginTop: theme.spacing.lg,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
  },
  retryButtonText: { color: '#ffffff', fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(28,25,23,0.6)', alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl },
  modalCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 27,
    padding: theme.spacing.xl,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
  },
  modalContent:{alignItems:'center',paddingBottom:4},
  qrArtwork:{position:'absolute',borderWidth:2,borderColor:'#ffffff',borderRadius:5,overflow:'hidden'},
  qrSwitch:{minHeight:44,justifyContent:'center'},
  qrSwitchText:{color:mobileDesign.emerald,fontSize:12,fontWeight:'700',textAlign:'center'},
  modalTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  modalMeta: { marginTop: theme.spacing.xs, color: theme.colors.textMuted, fontSize: 12, textAlign: 'center' },
  qrBox: {
    marginTop: theme.spacing.lg,
    padding: theme.spacing.md,
    backgroundColor: '#ffffff',
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  modalCode: { marginTop: theme.spacing.lg, color: theme.colors.text, fontWeight: '700', letterSpacing: 1 },
  modalPayload: { width:'100%',marginTop: theme.spacing.xs, color: theme.colors.textMuted, fontSize: 11,lineHeight:16,textAlign:'center' },
  modalNote: { marginTop: theme.spacing.sm, color: theme.colors.textMuted, fontSize: 11, textAlign: 'center' },
  modalCacheNote: { marginTop: theme.spacing.sm, color: '#92400e', fontSize: 10, textAlign: 'center' },
  modalClose: {
    marginTop: theme.spacing.lg,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
    minWidth: 120,
    alignItems: 'center',
  },
  modalCloseText: { color: '#ffffff', fontWeight: '700' },
  modalLoading: { paddingVertical: theme.spacing.xxl },
  errorTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '700', marginBottom: theme.spacing.sm },
  emptyTitle: { color: theme.colors.text, fontSize: 16, fontWeight: '700', marginBottom: theme.spacing.sm },
  mutedCenter: { color: theme.colors.textMuted, fontSize: 12, textAlign: 'center' },
})
