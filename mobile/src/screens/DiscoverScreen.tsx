import {useAdaptiveStyles,LightSurface} from '../ui/AppearanceProvider'
/**
 * Discover — GET /api/v1/discovery/home.
 *
 * Flat list of upcoming events (poster, title, date, price) with pull-to-refresh,
 * loading / error / empty states. Tapping a row opens EventDetail.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import {
  ApiClientError,
  api,
  formatDate,
  formatMinor,
  type DiscoveryEventCard,
  type DiscoveryHome,
} from '../api/client'
import { theme } from '../theme'
import { SectionHeading, LabelPill, TileGlyph, mobileDesign } from '../ui/PremiumUI'
import { useSession } from '../store/session'
import { HOME_STORIES } from '../lib/home-stories'
import { DiscoverFilterSheet } from '../components/DiscoverFilterSheet'
import { buildDiscoveryQuery, isDiscoveryFiltered, discoveryPriceLabel, type DiscoveryFilters } from '../lib/discovery-filters'
import type { DiscoverScreenProps } from '../navigation'

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; home: DiscoveryHome }
  | { status: 'ready'; home: DiscoveryHome }

export default function DiscoverScreen({ navigation }: DiscoverScreenProps) {
 const styles=useAdaptiveStyles(baseStyles)
  const { status } = useSession()
  const { width, fontScale } = useWindowDimensions()
  const singleColumn = width < 340 || fontScale > 1.25
  const focused = useIsFocused()
  const listRef = useRef<FlatList<DiscoveryEventCard>>(null)
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroPlaying, setHeroPlaying] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion)
    return () => sub.remove()
  }, [])
  useEffect(() => {
    if (!focused || !heroPlaying || reducedMotion) return
    const id = setInterval(() => setHeroIndex(index => (index + 1) % HOME_STORIES.length), 6500)
    return () => clearInterval(id)
  }, [focused, heroPlaying, reducedMotion])
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [serverResults, setServerResults] = useState<DiscoveryEventCard[] | null>(null)
  const [searchBusy, setSearchBusy] = useState(false)
  const [searchError, setSearchError] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [countries, setCountries] = useState<{ code: string; count: number }[]>([])
  const [advanced, setAdvanced] = useState<Pick<DiscoveryFilters,'country'|'city'|'mode'|'price'|'when'|'sort'>>({
    country: '', city: '', mode: '', price: '', when: '',sort:'',
  })
  const [searchTotal, setSearchTotal] = useState<number | null>(null)
  const [searchPage, setSearchPage] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState(false)
  const [retryFilters, setRetryFilters] = useState(0)
  const searchRevision = useRef(0)
  const timeZone = useMemo(() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
  }, [])
  const activeFilters: DiscoveryFilters = useMemo(() => ({q:search,category:category==='all'?'':category,...advanced}), [search,category,advanced])
  const filterKey = JSON.stringify(activeFilters)
  const isFiltered = isDiscoveryFiltered(activeFilters)
  const activeCount = Object.values(activeFilters).filter(v=>v?.trim()).length
  const setQuickFilter = (key: keyof typeof advanced, value: string) => {
    setAdvanced(old => ({...old,[key]:old[key] === value ? '' : value}))
  }
  const resetFilters = () => {
    setSearch('');setCategory('all');setAdvanced({country:'',city:'',mode:'',price:'',when:'',sort:''})
    setServerResults(null);setSearchError(false);setSearchBusy(false)
    listRef.current?.scrollToOffset({offset:0,animated:true})
  }
  useEffect(() => {
    let mounted=true
    void api.discovery.locations().then(data => { if(mounted) setCountries(data.countries) }).catch(() => {})
    return () => {mounted=false}
  }, [])

  const load = useCallback(async () => {
    setState((prev) => (prev.status === 'ready' || prev.status === 'empty' ? prev : { status: 'loading' }))
    try {
      const home = await api.discovery.home()
      setState(home.upcoming.length === 0 ? { status: 'empty', home } : { status: 'ready', home })
    } catch (err) {
      setState({
        status: 'error',
        message: err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Could not load the discovery feed.',
      })
    }
  }, [])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      const home = await api.discovery.home()
      setState(home.upcoming.length === 0 ? { status: 'empty', home } : { status: 'ready', home })
    } catch {
      // Keep showing the current list; pull-to-refresh failures stay silent
      // rather than wiping a usable screen with an error state.
    } finally {
      setRefreshing(false)
      setRetryFilters(value=>value+1)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Search the full public server catalogue using the web portal's exact
  // query vocabulary, never a misleading client-side subset of homepage items.
  // Ignore stale responses when the user edits filters during an in-flight call.
  useEffect(() => {
    const revision=++searchRevision.current
    if (!isFiltered) {
      setServerResults(null);setSearchBusy(false);setSearchError(false)
      setSearchTotal(null);setSearchPage(1)
      return
    }
    let cancelled=false
    setSearchBusy(true);setSearchError(false);setLoadMoreError(false);setServerResults(null)
    setSearchTotal(null);setSearchPage(1)
    const handle=setTimeout(() => {
      void api.discovery.filterEvents(buildDiscoveryQuery(activeFilters,1,timeZone)).then(result => {
        if (cancelled || revision!==searchRevision.current) return
        setServerResults(result.items);setSearchTotal(result.total)
        setSearchPage(1);setSearchError(false)
      }).catch(() => {
        if (cancelled || revision!==searchRevision.current) return
        setServerResults([]);setSearchError(true)
      }).finally(() => {
        if (!cancelled && revision===searchRevision.current) setSearchBusy(false)
      })
    },300)
    return () => {cancelled=true;clearTimeout(handle)}
  }, [filterKey,retryFilters,timeZone])

  const loadMore = async () => {
    if (!isFiltered || loadingMore || searchBusy || searchTotal === null ||
        (serverResults?.length ?? 0)>=searchTotal) return
    const revision=searchRevision.current
    setLoadingMore(true);setLoadMoreError(false)
    try {
      const result=await api.discovery.filterEvents(buildDiscoveryQuery(activeFilters,searchPage+1,timeZone))
      if (revision!==searchRevision.current) return
      setServerResults(old => {
        const previous=old ?? []
        const seen=new Set(previous.map(item=>item.id))
        return [...previous,...result.items.filter(item=>!seen.has(item.id))]
      })
      setSearchPage(page=>page+1)
      setSearchTotal(result.total)
    } catch { if(revision===searchRevision.current) setLoadMoreError(true) }
    finally {setLoadingMore(false)}
  }

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerActions}>
          <Pressable style={styles.headerAction} accessibilityRole="button" accessibilityLabel="Watch live events" onPress={() => navigation.navigate('LiveHub')}>
            <Text style={styles.headerActionText}>● Live</Text>
          </Pressable>
          <Pressable
            style={styles.headerAction}
            onPress={() => navigation.navigate(status === 'authenticated' ? 'Checkin' : 'Login')}
            accessibilityRole="button"
            accessibilityLabel={status === 'authenticated' ? 'Open check-in scanner' : 'Sign in'}
          >
            <Text style={styles.headerActionText}>{status === 'authenticated' ? 'Scan' : 'Sign in'}</Text>
          </Pressable>
        </View>
      ),
    })
  }, [navigation, status])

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
        <Text style={styles.errorTitle}>We couldn't reach iEventPlux</Text>
        <Text style={styles.errorBody}>{state.message}</Text>
        <Pressable style={styles.retryButton} onPress={() => void load()} accessibilityRole="button">
          <Text style={styles.retryButtonText}>Try again</Text>
        </Pressable>
      </View>
    )
  }

  const liveNow = state.home.liveNow.filter((e) => e.broadcasts.some((b) => b.status === 'LIVE'))
  const filtered = isFiltered
  const visibleUpcoming = filtered ? (serverResults ?? []) : state.home.upcoming
  const featured = state.home.featured[0]
  const story = HOME_STORIES[heroIndex] ?? HOME_STORIES[0]

  return (
    <View style={{flex:1}}>
    <FlatList<DiscoveryEventCard>
      ref={listRef}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      data={visibleUpcoming}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={
        <View>
          {!filtered ? <>
          <View style={styles.introRow}>
            <View style={{flex:1}}><Text style={styles.introTitle}>Discover</Text></View>
            {state.home.stats.liveNow > 0 ? <Text style={styles.liveShortcutText}>{state.home.stats.liveNow} live now</Text> : null}
          </View>
          </> : null}
          <View style={styles.searchField}>
            <Text style={styles.searchIcon} accessibilityElementsHidden>⌕</Text>
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search events or cities"
              placeholderTextColor={styles.meta.color}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search events"
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clearSearch}>
                <Text style={styles.clearSearchText}>×</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.filterControls}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open advanced event filters"
              style={styles.filterButton} onPress={()=>setFilterOpen(true)}>
              <Text style={styles.filterButtonText}>☷  Filters{activeCount?' · '+activeCount:''}</Text>
            </Pressable>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickFilters}>
              {([
                {key:'when' as const,value:'TODAY',label:'Today'},
                {key:'when' as const,value:'THIS_WEEKEND',label:'This weekend'},
                {key:'price' as const,value:'FREE',label:'Free'},
                {key:'mode' as const,value:'ONLINE',label:'Join online'},
              ]).map(item => <Pressable key={item.key+item.value} accessibilityRole="button"
                accessibilityState={{selected: advanced[item.key]===item.value}}
                style={[styles.quickChip,advanced[item.key]===item.value && styles.quickSelected]}
                onPress={()=>setQuickFilter(item.key,item.value)}>
                <Text style={[styles.quickText,advanced[item.key]===item.value && styles.quickTextSelected]}>{item.label}</Text>
              </Pressable>)}
            </ScrollView>
          </View>
          {!filtered ? (
          <View style={styles.hero} accessibilityLabel="Discover events worldwide">
            <Text style={styles.heroTitle}>{story.line} <Text style={styles.heroAccent}>{story.accent}</Text></Text>
            <View style={styles.heroActions}>
              {heroIndex===0 && featured ? <Pressable accessibilityRole="button" accessibilityLabel={'Open featured event: '+featured.title} style={styles.shopHeroButton} onPress={()=>navigation.navigate('EventDetail',{eventId:featured.id})}><Text style={styles.shopHeroText}>View event ›</Text></Pressable> : heroIndex===1 ? <Pressable accessibilityRole="button" style={styles.shopHeroButton} onPress={()=>navigation.navigate('LiveHub')}><Text style={styles.shopHeroText}>Watch live ›</Text></Pressable> : <Pressable accessibilityRole="button" style={styles.shopHeroButton} onPress={() => navigation.navigate(status === 'authenticated' ? 'OrganizerStudio' : 'Login')}><Text style={styles.shopHeroText}>Host an event ›</Text></Pressable>}
              {heroIndex!==2 ? <Pressable accessibilityRole="button" style={styles.organizerButton} onPress={() => navigation.navigate(status === 'authenticated' ? 'OrganizerStudio' : 'Login')}><Text style={styles.organizerButtonText}>Host event</Text></Pressable> : <Pressable accessibilityRole="button" style={styles.organizerButton} onPress={()=>navigation.navigate('LiveHub')}><Text style={styles.organizerButtonText}>Watch live</Text></Pressable>}
            </View>
            <View style={styles.heroControls}>
              {HOME_STORIES.map((story, index) => <Pressable key={story.label} accessibilityRole="button"
                accessibilityLabel={'Show highlight ' + (index + 1) + ': ' + story.label}
                accessibilityState={{selected:index===heroIndex}} onPress={() => setHeroIndex(index)} style={styles.heroControlTouch}>
                <View style={[styles.heroControlDot,index===heroIndex && styles.heroControlActive]} />
              </Pressable>)}
              <Pressable accessibilityRole="button" accessibilityLabel={heroPlaying ? 'Pause rotating highlights' : 'Resume rotating highlights'}
                onPress={() => setHeroPlaying(value => !value)} style={styles.heroPause}>
                <Text style={styles.heroPauseText}>{heroPlaying ? 'Ⅱ  Pause' : '▶  Play'}</Text>
              </Pressable>
            </View>
          </View>

          ) : null}
          {!filtered ? <View style={styles.shortcutSection}>
            <SectionHeading title="Explore iEventPlux" />
            <View style={styles.shortcutGrid}>
              {([
                {title:'Meetings', detail:'Host or join a meeting', kind:'meeting', run:()=>status==='authenticated'?navigation.navigate('PersonalMeetings'):navigation.navigate('Login',{returnTo:'PersonalMeetings'})},
                {title:'Live', detail:'Watch live events', kind:'live', run:()=>navigation.navigate('LiveHub')},
                {title:'Marketplace', detail:'Browse and shop', kind:'store', run:()=>navigation.navigate('Marketplace')},
                {title:'Messages', detail:'Chat with friends', kind:'message', run:()=>navigation.navigate('DirectMessages')},
                {title:'Create', detail:'Events and businesses', kind:'event', run:()=>navigation.navigate('CreateHub')},
                {title:'Reels', detail:'Watch creator videos', kind:'spark', run:()=>navigation.navigate('Reels')},
              ] as const).map(item => <Pressable key={item.title} accessibilityRole="button" accessibilityLabel={item.title} accessibilityHint={item.detail}
                onPress={item.run} style={({pressed})=>[styles.shortcutCard,singleColumn&&styles.shortcutFull,pressed&&styles.cardPressed]}>
                <Text style={styles.shortcutTitle}>{item.title}</Text>
                <Text style={styles.shortcutDetail}>{item.detail}</Text>
                <View style={styles.shortcutGlyph}><TileGlyph kind={item.kind} size={38}/></View>
              </Pressable>)}
            </View>
            <Pressable accessibilityRole="button" onPress={()=>status==='authenticated'?navigation.navigate('SellerStudio'):navigation.navigate('Login',{returnTo:'SellerStudio'})} style={styles.storeShortcut}><Text style={styles.storeShortcutText}>My stores ›</Text></Pressable>
          </View> : null}
          {filtered ? <View style={styles.activeFilterBanner}>
            <Text style={styles.activeFilterLabel}>{activeCount} active</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Clear all event filters" onPress={resetFilters}><Text style={styles.clearFilterLabel}>Clear all</Text></Pressable>
          </View> : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={styles.categoryRow}>
            {[{ slug: 'all', name: 'All events' }, ...state.home.categories].map((option) => (
              <Pressable
                key={option.slug}
                onPress={() => setCategory(option.slug)}
                style={[styles.categoryPill, category === option.slug && styles.categoryPillSelected]}
                accessibilityRole="button"
                accessibilityState={{ selected: category === option.slug }}
                accessibilityLabel={option.name}
              >
                <Text style={[styles.categoryText, category === option.slug && styles.categoryTextSelected]}>{option.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {featured && !filtered ? (
            <View style={styles.sectionBlock}>
              <SectionHeading title="Featured" />
              <FeaturedEventCard event={featured} onPress={() => navigation.navigate('EventDetail', { eventId: featured.id })} />
            </View>
          ) : null}

          {liveNow.length > 0 && !filtered ? (
            <View style={styles.liveSection}>
              <SectionHeading title="Live now" action="Watch live" onAction={()=>navigation.navigate('LiveHub')} />
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={liveNow}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                  <LiveNowCard
                    event={item}
                    onPress={() => {
                      const live = item.broadcasts.find((b) => b.status === 'LIVE')
                      if (live) navigation.navigate('Broadcast', { broadcastId: live.id })
                    }}
                  />
                )}
              />
            </View>
          ) : null}

          <SectionHeading title={filtered?'Matching events':'Upcoming events'}
            subtitle={`${filtered && searchTotal!==null ? searchTotal : visibleUpcoming.length} events`} />
          {filtered && searchBusy ? (
            <View style={styles.searchStatus}>
              <ActivityIndicator color={theme.colors.primary} size="small" />
              <Text style={styles.searchStatusText}>Searching all published events…</Text>
            </View>
          ) : null}
          {filtered && searchError ? (
            <View><Text style={styles.searchError} accessibilityRole="alert">Event search could not be completed. No stale results are shown.</Text>
              <Pressable accessibilityRole="button" style={styles.searchRetry} onPress={()=>setRetryFilters(n=>n+1)}><Text style={styles.searchRetryText}>Try search again</Text></Pressable>
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        filtered && (searchBusy || searchError) ? null : <View style={styles.filterEmpty}>
          <Text style={styles.emptyTitle}>{filtered ? 'No matching events' : 'No upcoming events yet'}</Text>
          <Text style={styles.errorBody}>{filtered ? 'Try another search or category to explore more gatherings.' : 'Organizers will appear here as they publish real experiences. Explore the live and social sections in the meantime.'}</Text>
          {filtered ? <Pressable style={styles.retryButton} accessibilityRole="button" onPress={resetFilters}>
            <Text style={styles.retryButtonText}>Clear filters</Text>
          </Pressable> : null}
        </View>
      }
      renderItem={({ item }) => (
        <EventRow
          event={item}
          onPress={() => navigation.navigate('EventDetail', { eventId: item.id })}
        />
      )}
      ListFooterComponent={filtered && searchTotal!==null && (serverResults?.length??0)<searchTotal ?
        <View>{loadMoreError ? <Text style={styles.searchError} accessibilityRole="alert">Could not load more events. Your existing results are preserved.</Text> : null}
          <Pressable accessibilityRole="button" disabled={loadingMore} style={styles.loadMore} onPress={() => void loadMore()}>
            <Text style={styles.loadMoreText}>{loadingMore ? 'Loading more…' : loadMoreError ? 'Retry loading more' : 'Load more events'}</Text>
          </Pressable></View> : null}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.colors.primary} />
      }
    />
    <LightSurface><DiscoverFilterSheet visible={filterOpen} filters={activeFilters} categories={state.home.categories}
      countries={countries} onClose={()=>setFilterOpen(false)} onApply={next=>{
        setSearch(next.q);setCategory(next.category || 'all')
        setAdvanced({country:next.country,city:next.city,mode:next.mode,price:next.price,when:next.when,sort:next.sort??''})
        setFilterOpen(false)
        listRef.current?.scrollToOffset({offset:0,animated:true})
      }} /></LightSurface>
    </View>
  )
}

function FeaturedEventCard({ event, onPress }: { event: DiscoveryEventCard; onPress: () => void }) {
 const styles=useAdaptiveStyles(baseStyles)
  return <Pressable style={({pressed}) => [styles.featuredCard, pressed && styles.cardPressed]}
    onPress={onPress} accessibilityRole="button" accessibilityLabel={'View featured event ' + event.title}>
    {event.coverImageUrl ? <Image source={{uri:event.coverImageUrl}} style={styles.featuredImage} accessibilityLabel={event.title+' event artwork'} />
      : <View style={[styles.featuredImage,styles.posterPlaceholder]} />}
    <View style={styles.featuredBody}>
      <Text style={styles.featuredMeta}>{formatDate(event.startsAt)} · {event.city ?? 'See event details'}</Text>
      <Text style={styles.featuredTitle}>{event.title}</Text>
      <Text style={styles.featuredOrg}>{event.org.name}</Text>
      <View style={styles.featuredBottom}><Text style={styles.featuredAction}>View details & tickets  →</Text><Text style={styles.featuredPrice}>{discoveryPriceLabel(event.ticketTypes??[],formatMinor)}</Text></View>
    </View>
  </Pressable>
}

function LiveNowCard({ event, onPress }: { event: DiscoveryHome['liveNow'][number]; onPress: () => void }) {
 const styles=useAdaptiveStyles(baseStyles)
  return (
    <Pressable
      style={({ pressed }) => [styles.liveCard, pressed && styles.cardPressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Watch ${event.title} live`}
    >
      <View style={styles.liveBadge}>
        <Text style={styles.liveBadgeText}>LIVE</Text>
      </View>
      {event.coverImageUrl ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- React Native Image uses accessibility props, not alt
        <Image source={{ uri: event.coverImageUrl }} style={styles.livePoster} accessibilityLabel={`${event.title} artwork`} />
      ) : (
        <View style={[styles.livePoster, styles.posterPlaceholder]}>
          <Text style={styles.posterPlaceholderText} numberOfLines={3}>
            {event.title}
          </Text>
        </View>
      )}
      <View style={styles.liveCardBody}>
        <Text style={styles.liveCardTitle} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={styles.liveCardMeta} numberOfLines={1}>
          {event.org.name} · {event.mode === 'HYBRID' ? 'Hybrid' : 'Online'}
        </Text>
        <Text style={styles.liveWatch}>Watch ›</Text>
      </View>
    </Pressable>
  )
}

function EventRow({ event, onPress }: { event: DiscoveryEventCard; onPress: () => void }) {
 const styles=useAdaptiveStyles(baseStyles)
  const priceLabel = discoveryPriceLabel(event.ticketTypes??[],formatMinor)
  return <Pressable style={({pressed}) => [styles.card,pressed && styles.cardPressed]}
    onPress={onPress} accessibilityRole="button" accessibilityLabel={'Open event ' + event.title}>
    <View style={styles.eventPosterWrap}>
      {event.coverImageUrl ? <Image source={{uri:event.coverImageUrl}} style={styles.poster} accessibilityLabel={event.title+' artwork'} />
        : <View style={[styles.poster,styles.posterPlaceholder]}><Text style={styles.posterPlaceholderText} numberOfLines={2}>{event.title}</Text></View>}

    </View>
    <View style={styles.cardBody}>
      <Text style={styles.eventDate}>{formatDate(event.startsAt)} · {event.city || (event.mode === 'VIRTUAL' || event.mode === 'ONLINE' ? 'Online' : 'Location TBA')}</Text>
      <View style={styles.eventTextRow}>
        <View style={{flex:1}}>
          <Text style={styles.title}>{event.title}</Text>
          <Text style={styles.meta}>By {event.org.name}</Text>
        </View>
        <View style={styles.arrowBox}><Text style={styles.arrowText}>↗</Text></View>
      </View>
      <View style={styles.cardFooter}>
        <LabelPill label={event.mode === 'VIRTUAL' || event.mode === 'ONLINE' ? 'Online event' : event.mode === 'HYBRID' ? 'Hybrid experience' : 'In person'} />
        <Text style={styles.price}>{priceLabel}</Text>
      </View>
    </View>
  </Pressable>
}

const baseStyles=StyleSheet.create({
  list: { backgroundColor: theme.colors.bg },
  listContent: { paddingHorizontal: mobileDesign.layout.edge, paddingTop: 8, paddingBottom: 24 },
  introRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  introLabel: { color: theme.colors.primary, fontSize: 12, letterSpacing: 1.7, fontWeight: '700', marginBottom: 6 },
  introTitle: { color: theme.colors.text, fontSize: 24, fontWeight: '700', letterSpacing: -1.0 },
  liveShortcut: { backgroundColor: '#f9eeee', borderRadius: 100, paddingHorizontal: 13, minHeight: 44, justifyContent: 'center' },
  liveShortcutText: { color: '#a73530', fontSize: 12, fontWeight: '700', letterSpacing: .2 },
  hero: { backgroundColor: '#e9f7f2', borderRadius: 20, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 2, marginBottom: 12, overflow: 'hidden' },
  heroEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  heroDot: { width: 7, height: 7, backgroundColor: '#f3c464', borderRadius: 4 },
  heroKicker: { color: '#d8fbe9', fontSize: 12, fontWeight: '700', letterSpacing: 1.15, flexShrink: 1 },
  heroTitle: { color: mobileDesign.ink, fontSize: 20, fontWeight: '700', letterSpacing: -.4, lineHeight: 28, maxWidth:320 },
  heroAccent: { color: mobileDesign.emerald, fontSize: 20, fontWeight: '700', letterSpacing: -.4, lineHeight: 28 },
  heroBody: { color: '#e2f2ee', fontSize: 13, lineHeight: 19, marginTop: 9, maxWidth:340 },
  heroStatsRow: { flexDirection: 'row', flexWrap:'wrap', alignItems: 'center', marginTop: 17, gap: 18 },
  heroStat: { alignItems: 'flex-start' },
  heroStatValue: { color: '#ffffff', fontWeight: '700', fontSize: 20 },
  heroStatLabel: { color: '#b9dccd', fontSize: 12, fontWeight: '600', marginTop: 2 },
  heroStatDivider: { height: 25, borderLeftWidth: 1, borderLeftColor: '#7caf9f' },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  shopHeroButton: { paddingHorizontal: 14, minHeight: 44, borderRadius: 22, backgroundColor: mobileDesign.emerald, justifyContent: 'center', alignItems: 'center' },
  shopHeroText: { fontSize: 12, fontWeight: '800', color: '#ffffff' },
  organizerButton: { paddingHorizontal: 12, minHeight: 44, borderRadius: 22, backgroundColor:'#ffffff', justifyContent: 'center', alignItems: 'center' },
  organizerButtonText: { color: mobileDesign.emerald, fontSize: 12, fontWeight: '800' },
  hostAction: { alignSelf:'flex-start', minHeight:44, justifyContent:'center', marginTop:0 },
  hostText: { color:'#e5f8f2',fontSize: 12,fontWeight:'800' },
  heroControls: { flexDirection:'row',alignItems:'center',marginTop:0,gap:2 },
  heroControlTouch:{width:44,height:44,justifyContent:'center',alignItems:'center'},
  heroControlDot:{width:9,height:6,borderRadius:4,backgroundColor:'#63988c'},
  heroControlActive:{width:23,backgroundColor:mobileDesign.emerald},
  heroPause:{minHeight:44,marginLeft:5,justifyContent:'center',paddingHorizontal:6},
  heroPauseText:{fontWeight:'800',color:mobileDesign.emerald,fontSize: 12},
  heroFeatured:{marginTop:17,borderRadius:17,backgroundColor:'#ffffff22',borderWidth:1,borderColor:'#ffffff44',padding:10,flexDirection:'row',alignItems:'center',gap:10},
  heroFeaturedImage:{height:43,width:43,borderRadius:9,backgroundColor:'#30685a'},
  heroFeaturedText:{flex:1},heroFeaturedLabel:{color:'#abddce',fontSize: 12,fontWeight:'800',letterSpacing:1.0},
  heroFeaturedTitle:{color:'#ffffff',fontSize: 12,fontWeight:'800',marginTop:3},
  heroFeaturedArrow:{color:'#d5f3e5',fontSize:22,fontWeight:'700'},
  heroFeatureSymbol:{height:43,width:43,overflow:'hidden',backgroundColor:'#ffffff18',borderRadius:10,textAlign:'center',textAlignVertical:'center',color:'#d5f3e5',fontSize:23},
  shortcutSection:{marginBottom:12},
  shortcutGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:10},
  shortcutCard:{width:'48.5%',backgroundColor:mobileDesign.white,borderRadius:18,padding:12,gap:3,minHeight:100},
  shortcutFull:{width:'100%'},
  shortcutTitle:{fontSize:15,lineHeight:20,fontWeight:'700',color:mobileDesign.ink},
  shortcutDetail:{fontSize:12,lineHeight:17,color:mobileDesign.inkMuted},
  shortcutGlyph:{alignItems:'flex-end',marginTop:2},
  storeShortcut:{minHeight:44,alignSelf:'flex-start',justifyContent:'center',paddingHorizontal:4},
  storeShortcutText:{fontSize:13,fontWeight:'700',color:mobileDesign.emerald},
  searchField: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, minHeight: 44, marginBottom: 7, paddingHorizontal: 10, shadowColor:mobileDesign.shadow,shadowOpacity:.04,shadowRadius:10,shadowOffset:{width:0,height:4},elevation:1 },
  searchIcon: { fontSize: 26, color: theme.colors.primary, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text, paddingVertical: 6 },
  clearSearch: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearSearchText: { color: theme.colors.textMuted, fontSize: 25 },
  filterControls:{flexDirection:'row',alignItems:'center',gap:9,marginBottom:12},
  filterButton:{minHeight:42,borderRadius:12,backgroundColor:theme.web.tealSoft,borderColor:theme.colors.primary,borderWidth:1,paddingHorizontal:14,justifyContent:'center'},
  filterButtonText:{fontSize: 12,fontWeight: '700',color:theme.colors.primary},
  quickFilters:{alignItems:'center',gap:7,paddingRight:12},
  quickChip:{minHeight:44,borderRadius:13,borderWidth:1,borderColor:theme.colors.border,backgroundColor:'#fff',paddingHorizontal:12,justifyContent:'center'},
  quickSelected:{backgroundColor:theme.colors.primary,borderColor:theme.colors.primary},
  quickText:{fontSize: 12,color:theme.colors.text,fontWeight:'700'},
  quickTextSelected:{color:'#fff'},
  activeFilterBanner:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:12},
  activeFilterLabel:{color:theme.colors.textMuted,fontSize: 12,flex:1},
  clearFilterLabel:{color:theme.colors.primary,fontWeight:'800',fontSize: 12},
  searchError:{fontSize: 12,color:theme.colors.danger,marginBottom:9},
  searchRetry:{minHeight:42,alignSelf:'flex-start',paddingHorizontal:15,backgroundColor:theme.web.tealSoft,borderRadius:12,justifyContent:'center',marginBottom:15},
  searchRetryText:{fontSize: 12,fontWeight:'800',color:theme.colors.primary},
  loadMore:{minHeight:47,borderWidth:1,borderColor:theme.colors.border,borderRadius:14,backgroundColor:'#fff',marginTop:7,alignItems:'center',justifyContent:'center'},
  loadMoreText:{fontSize: 12,color:theme.colors.primary,fontWeight:'800'},
  categoryScroll: { marginBottom: 18 },
  searchStatus: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  searchStatusText: { color: theme.colors.textMuted, fontSize: 12, lineHeight: 19, marginBottom: 10 },
  categoryRow: { gap: 8, paddingBottom: 3 },
  categoryPill: { borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6, minHeight: 44, justifyContent: 'center' },
  categoryPillSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  categoryText: { color: theme.colors.textMuted, fontWeight: '700', fontSize: 12 },
  categoryTextSelected: { color: '#ffffff' },
  sectionBlock: { marginBottom: 22 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.25 },
  sectionCount: { color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' },
  livePill: { color: theme.colors.danger, fontWeight: '800', fontSize: 12 },
  featuredCard: { borderRadius: 18, backgroundColor: '#fff', borderWidth:1,borderColor:theme.colors.border, overflow: 'hidden' },
  featuredImage: { width: '100%',aspectRatio:16/9,resizeMode: 'cover' },
  featuredTint: { position:'absolute',left:0,right:0,top:0,bottom:0,backgroundColor:'rgba(3,20,29,.56)' },
  featuredChip:{position:'absolute',top:14,left:14,backgroundColor:'#101b25bf',borderRadius:18,paddingHorizontal:12,paddingVertical:8,borderWidth:1,borderColor:'#ffffff55'},
  featuredBody: {padding:10},
  featuredLabel: {fontSize: 12,fontWeight: '700',color:'#fff',letterSpacing:1.1},
  featuredTitle: {color:theme.colors.text,fontWeight:'700',fontSize:17,lineHeight:23,marginTop:5},
  featuredMeta:{color:theme.colors.primaryDark,fontSize: 12,marginTop:3},
  featuredOrg:{color:theme.colors.textMuted,fontSize: 12,marginTop:4},
  featuredBottom:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderTopWidth:1,borderTopColor:theme.colors.border,marginTop:10,paddingTop:9},
  featuredPrice:{color:theme.colors.primaryDark,fontWeight: '700',fontSize: 12},
  featuredAction:{color:theme.colors.primaryDark,fontWeight:'800',fontSize: 12},
  filterEmpty: { alignItems: 'center', padding: theme.spacing.xxl, backgroundColor: theme.colors.card, borderRadius: theme.radius.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl, backgroundColor: theme.colors.bg },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerAction: { paddingHorizontal: theme.spacing.sm, minHeight: 44, justifyContent: 'center' },
  headerActionText: { color: theme.colors.primaryDark, fontWeight: '700', fontSize: 12 },
  liveSection: { marginBottom: theme.spacing.lg },
  liveSectionTitle: { color: theme.colors.text, fontSize: 19, fontWeight: '800', marginBottom: theme.spacing.sm },
  liveCard: {
    width: 168,
    marginRight: theme.spacing.md,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  liveBadge: {
    position: 'absolute',
    top: theme.spacing.sm,
    left: theme.spacing.sm,
    zIndex: 1,
    backgroundColor: theme.colors.danger,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
  },
  liveBadgeText: { color: '#ffffff', fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  livePoster: { width: '100%', height: 96, resizeMode: 'cover' },
  liveCardBody: { padding: theme.spacing.md },
  liveCardTitle: { color: theme.colors.text, fontSize: 12, fontWeight: '700' },
  liveCardMeta: { color: theme.colors.textMuted, fontSize: 12, marginTop: 2 },
  liveWatch: { color: theme.colors.primaryDark, fontWeight: '700', fontSize: 12, marginTop: theme.spacing.xs },
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.lg,
    overflow: 'hidden',
  },
  cardPressed: { opacity: 0.85 },
  poster: { width: '100%',aspectRatio: 16/9,resizeMode: 'cover' },
  posterTopLabel:{position:'absolute',top:13,left:13,backgroundColor:'#091c2fae',borderRadius:10,paddingHorizontal:10,paddingVertical:7,borderWidth:1,borderColor:'#ffffff3c'},
  posterTopText:{fontSize: 12,color:'#ffffff',fontWeight: '700',letterSpacing:1},
  eventTextRow:{flexDirection:'row',alignItems:'center',gap:10},
  arrowBox:{width:38,height:38,borderRadius:13,backgroundColor:mobileDesign.mintSoft,justifyContent:'center',alignItems:'center'},
  arrowText:{fontSize:21,fontWeight:'800',color:mobileDesign.emerald},
  eventPosterWrap: {position:'relative',backgroundColor:'#0d5349'},
  eventPosterShade:{position:'absolute',left:0,right:0,bottom:0,height:46,backgroundColor:'#091b28a8'},
  eventPosterInfo:{position:'absolute',left:12,bottom:11},
  eventPosterInfoText:{color:'#fff',fontWeight:'800',fontSize: 12},
  posterPlaceholder: { backgroundColor: theme.colors.primaryDark, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.sm },
  posterPlaceholderText: { color: '#ffffff', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  cardBody:{padding:10},
  eventDate:{color:theme.colors.primaryDark,fontSize:12,fontWeight:'600',lineHeight:18,marginBottom:6},
  cardFooter:{flexDirection:'row',flexWrap:'wrap',gap:10,justifyContent:'space-between',alignItems:'center',marginTop:10},
  modeBadge:{backgroundColor:'#edf7f4',paddingHorizontal:11,paddingVertical:7,borderRadius:18,borderWidth:1,borderColor:theme.colors.border},
  modeText:{fontSize: 12,color:theme.colors.primary,fontWeight:'800'},
  title: { color: theme.colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  meta: { color: theme.colors.textMuted, fontSize: 12, marginTop: theme.spacing.xs },
  price: { color: theme.colors.primaryDark, fontWeight: '700', marginTop: theme.spacing.sm, fontSize: 14 },
  errorTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '700', marginBottom: theme.spacing.sm },
  errorBody: { color: theme.colors.textMuted, fontSize: 12, textAlign: 'center' },
  retryButton: {
    marginTop: theme.spacing.xl,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
  },
  retryButtonText: { color: '#ffffff', fontWeight: '700' },
  emptyTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '700', marginBottom: theme.spacing.sm },
})
