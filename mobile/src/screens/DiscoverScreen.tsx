import {textSlot} from '../lib/card-slots'
import Svg,{Path,Circle,Defs,LinearGradient,Stop,Rect} from 'react-native-svg'
import {AppBrand} from '../components/AppBrand'
import {ThemeToggle} from '../components/ThemeToggle'
import {useAppearance} from '../ui/AppearanceProvider'
import {eventSectionLayout} from '../lib/event-section-layout'
import {useAdaptiveStyles} from '../ui/AppearanceProvider'
/**
 * Discover — GET /api/v1/discovery/home.
 *
 * Flat list of upcoming events (poster, title, date, price) with pull-to-refresh,
 * loading / error / empty states. Tapping a row opens EventDetail.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  ActivityIndicator,
  FlatList,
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
import {DiscoveryArtwork} from '../components/DiscoveryArtwork'
import {DiscoverActivity,useDiscoverActivity} from '../components/DiscoverActivity'
import {VerifiedReelMedia} from '../components/VerifiedReelMedia'
import {trustedReelVideoUrl} from '../lib/reel-playback'
import { DiscoverFilterSheet } from '../components/DiscoverFilterSheet'
import { buildDiscoveryQuery, isDiscoveryFiltered, discoveryPriceLabel, discoveryLocation, type DiscoveryFilters } from '../lib/discovery-filters'
import type { DiscoverScreenProps } from '../navigation'

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; home: DiscoveryHome }
  | { status: 'ready'; home: DiscoveryHome }

export default function DiscoverScreen({ navigation }: DiscoverScreenProps) {
  const {dark}=useAppearance()
 const styles=useAdaptiveStyles(baseStyles)
  const { status } = useSession()
  const { width, fontScale } = useWindowDimensions()
  const compactHeader=width<380||fontScale>1.2
  const singleColumn = width < 340 || fontScale > 1.25
  const focused = useIsFocused()
  const listRef = useRef<FlatList<DiscoveryEventCard>>(null)
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroPlaying, setHeroPlaying] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [appActive,setAppActive]=useState(AppState.currentState==='active'),[heroVisible,setHeroVisible]=useState(false)
  const heroBounds=useRef<{y:number;height:number}|null>(null),viewport=useRef({offset:0,height:0})
  const updateHeroVisibility=()=>{const b=heroBounds.current,v=viewport.current;setHeroVisible(!!b&&v.height>0&&Math.min(b.y+b.height,v.offset+v.height)-Math.max(b.y,v.offset)>=b.height*.6)}
  const [browseAll,setBrowseAll]=useState(false),[activityRevision,setActivityRevision]=useState(0)
  const activity=useDiscoverActivity(activityRevision)
  useEffect(()=>{const sub=AppState.addEventListener('change',v=>setAppActive(v==='active'));return()=>sub.remove()},[])
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion)
    return () => sub.remove()
  }, [])
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const slides=useMemo(()=>state.status==='ready'||state.status==='empty'?Array.from(new Map([...state.home.featured,...state.home.upcoming].map(e=>[e.id,e])).values()).slice(0,5):[],[state])
  const videoClip=activity.clips.find(c=>trustedReelVideoUrl(c.url))
  const slideCount=slides.length+(videoClip?1:0)
  useEffect(()=>{if(heroIndex>=slideCount)setHeroIndex(0)},[slideCount,heroIndex])
  useEffect(() => {
    if (!focused || !appActive || !heroVisible || !heroPlaying || reducedMotion || slideCount<2) return
    // Give the video slide time to play; never autoplay off screen.
    const id = setInterval(() => setHeroIndex(index => (index + 1) % slideCount), videoClip?12000:6500)
    return () => clearInterval(id)
  }, [focused,appActive,heroVisible,heroPlaying,reducedMotion,slideCount,videoClip?.id])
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
  const isFiltered = browseAll || isDiscoveryFiltered(activeFilters)
  const activeCount = Object.values(activeFilters).filter(v=>v?.trim()).length
  const setQuickFilter = (key: keyof typeof advanced, value: string) => {
    listRef.current?.scrollToOffset({offset:0,animated:false})
    setAdvanced(old => ({...old,[key]:old[key] === value ? '' : value}))
  }
  const resetFilters = () => {
    setBrowseAll(false);setSearch('');setCategory('all');setAdvanced({country:'',city:'',mode:'',price:'',when:'',sort:''})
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
    setRefreshing(true);setActivityRevision(v=>v+1)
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
  }, [filterKey,retryFilters,timeZone,browseAll])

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
      headerTitle:()=> <AppBrand inverted={dark} compact={compactHeader}/>,
      headerRight: () => (
        <View style={styles.headerActions}>
          <ThemeToggle inverted={dark}/>
          <Pressable style={styles.headerAction} accessibilityRole="button" accessibilityLabel="Watch live events" onPress={() => navigation.navigate('LiveHub')}>
            <Svg width={21} height={21} viewBox="0 0 24 24" stroke={styles.headerActionText.color} fill="none" strokeWidth={1.8} strokeLinecap="round"><Circle cx={12} cy={12} r={2} fill={styles.headerActionText.color}/><Path d="M7 7a7 7 0 0 0 0 10m10-10a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16"/></Svg>
          </Pressable>
          <Pressable
            style={styles.headerAction}
            onPress={() => navigation.navigate(status === 'authenticated' ? 'Checkin' : 'Login')}
            accessibilityRole="button"
            accessibilityLabel={status === 'authenticated' ? 'Open check-in scanner' : 'Sign in'}
          >
            <Svg width={21} height={21} viewBox="0 0 24 24" stroke={styles.headerActionText.color} fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{status==='authenticated'?<Path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 12h10"/>:<><Circle cx={12} cy={8} r={3}/><Path d="M5 21v-2a7 7 0 0 1 14 0v2"/></>}</Svg>
          </Pressable>
        </View>
      ),
    })
  }, [navigation, status, styles,dark,compactHeader])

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
  const visibleUpcoming = filtered ? (serverResults ?? []) : []
  const featured = slides[heroIndex-(videoClip?1:0)]??slides[0]
  const playingVideo=!!videoClip&&heroIndex===0
  const browse=(slug='all')=>{setCategory(slug);setBrowseAll(true);listRef.current?.scrollToOffset({offset:0,animated:false})}

  return (
    <View style={[styles.list,{flex:1}]}>
    <View style={styles.stickyControls}>
          <View style={styles.searchBar}>
          <View style={styles.searchField}>
            <Text style={styles.searchIcon} accessibilityElementsHidden>⌕</Text>
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={value=>{setSearch(value);listRef.current?.scrollToOffset({offset:0,animated:false})}}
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

            <Pressable accessibilityRole="button" accessibilityLabel="Open advanced event filters"
              style={styles.filterButton} onPress={()=>setFilterOpen(true)}>
              <Text style={styles.filterButtonText}>☷  Filters{activeCount?' · '+activeCount:''}</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={styles.categoryRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="For you" accessibilityState={{selected:!filtered}} style={[styles.categoryPill,!filtered&&styles.categoryPillSelected]} onPress={resetFilters}><Text style={[styles.categoryText,!filtered&&styles.categoryTextSelected]}>For you</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="All events" accessibilityState={{selected:browseAll&&activeCount===0}} style={[styles.categoryPill,browseAll&&activeCount===0&&styles.categoryPillSelected]} onPress={()=>{resetFilters();setBrowseAll(true)}}><Text style={[styles.categoryText,browseAll&&activeCount===0&&styles.categoryTextSelected]}>All events</Text></Pressable>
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
            {state.home.categories.map((option) => (
              <Pressable
                key={option.slug}
                onPress={() => {setBrowseAll(false);setCategory(previous=>previous===option.slug?'all':option.slug);listRef.current?.scrollToOffset({offset:0,animated:false})}}
                style={[styles.categoryPill, (category===option.slug) && styles.categoryPillSelected]}
                accessibilityRole="button"
                accessibilityState={{ selected: (category===option.slug) }}
                accessibilityLabel={option.name}
              >
                <Text style={[styles.categoryText, (category===option.slug) && styles.categoryTextSelected]}>{option.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

    </View>
    <FlatList<DiscoveryEventCard>
      ref={listRef}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      data={visibleUpcoming}
      keyboardShouldPersistTaps="handled"
      onLayout={e=>{viewport.current.height=e.nativeEvent.layout.height;updateHeroVisibility()}}
      onScroll={e=>{viewport.current.offset=e.nativeEvent.contentOffset.y;viewport.current.height=e.nativeEvent.layoutMeasurement.height;updateHeroVisibility()}} scrollEventThrottle={100}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={
        <View>
          {!filtered&&slides.length>0?<View style={styles.referenceFeed}><SectionHeading title="Discover events" action="See all" onAction={()=>browse()}/>{slides.slice(0,3).map((event,index)=><EventRow key={event.id} event={event} featured artworkTone={index} onPress={()=>navigation.navigate('EventDetail',{eventId:event.id})}/>)}</View>:null}
          {!filtered&&slideCount>0?<View style={styles.heroBlock} onLayout={e=>{heroBounds.current={y:e.nativeEvent.layout.y+8,height:e.nativeEvent.layout.height};updateHeroVisibility()}}>
            <View style={styles.heroMedia}>
             {playingVideo&&videoClip?<><VerifiedReelMedia clip={videoClip} active={focused&&appActive&&heroVisible&&heroPlaying&&!reducedMotion}/><Pressable style={styles.heroCaption} accessibilityRole="button" onPress={()=>navigation.navigate('EventDetail',{eventId:videoClip.event.id})}><Text style={styles.heroTag}>CREATOR VIDEO</Text><Text numberOfLines={2} style={styles.heroOverlayTitle}>{videoClip.event.title}</Text><Text style={styles.heroCta}>Explore event ›</Text></Pressable></>:featured?<Pressable style={StyleSheet.absoluteFillObject} accessibilityRole="button" accessibilityLabel={'Open featured event: '+featured.title} onPress={()=>navigation.navigate('EventDetail',{eventId:featured.id})}><DiscoveryArtwork uri={featured.coverImageUrl} title={featured.title} style={StyleSheet.absoluteFillObject}/><View style={styles.heroCaption}><Text style={styles.heroTag}>FEATURED EVENT · {formatDate(featured.startsAt)}</Text><Text numberOfLines={2} style={styles.heroOverlayTitle}>{featured.title}</Text><Text style={styles.heroCta}>View event & tickets ›</Text></View></Pressable>:null}
            </View>
            <View style={styles.heroControls}>{Array.from({length:slideCount},(_,i)=><Pressable key={i} accessibilityRole="button" accessibilityLabel={'Show highlight '+(i+1)} accessibilityState={{selected:i===heroIndex}} onPress={()=>setHeroIndex(i)} style={styles.heroControlTouch}><View style={[styles.heroControlDot,i===heroIndex&&styles.heroControlActive]}/></Pressable>)}{slideCount>1&&<Pressable accessibilityRole="button" accessibilityLabel={heroPlaying?'Pause rotating highlights':'Resume rotating highlights'} onPress={()=>setHeroPlaying(v=>!v)} style={styles.heroPause}><Text style={styles.heroPauseText}>{heroPlaying?'Ⅱ Pause':'▶ Play'}</Text></Pressable>}</View>
          </View>:null}
          {!filtered&&liveNow.length>0?<View style={styles.liveSection}><SectionHeading title="Live now" action="Watch live" onAction={()=>navigation.navigate('LiveHub')}/><ScrollView horizontal showsHorizontalScrollIndicator={false}>{liveNow.slice(0,8).map(item=><LiveNowCard key={item.id} event={item} onPress={()=>{const live=item.broadcasts.find(b=>b.status==='LIVE');if(live)navigation.navigate('Broadcast',{broadcastId:live.id})}}/>)}</ScrollView></View>:null}
          {!filtered&&state.home.upcoming.length>0?<View style={styles.sectionBlock}><SectionHeading title="Coming up" action="See all" onAction={()=>browse()}/><EventPreviewSection events={state.home.upcoming.slice(0,8)} onOpen={item=>navigation.navigate('EventDetail',{eventId:item.id})}/></View>:null}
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
                {title:'Services',detail:'Find approved service providers',kind:'spark',run:()=>navigation.navigate('Services')},
                {title:'Jobs',detail:'Browse reviewed vacancies',kind:'organizer',run:()=>navigation.navigate('Jobs')},
              ] as const).map(item => <Pressable key={item.title} accessibilityRole="button" accessibilityLabel={item.title} accessibilityHint={item.detail}
                onPress={item.run} style={({pressed})=>[styles.shortcutCard,singleColumn&&styles.shortcutFull,pressed&&styles.cardPressed]}>
                <TileGlyph kind={item.kind} size={36}/><View style={styles.shortcutCopy}><Text style={styles.shortcutTitle}>{item.title}</Text><Text style={styles.shortcutDetail} numberOfLines={2}>{item.detail}</Text></View>
              </Pressable>)}
            </View>
            <View style={styles.storeShortcutRow}><Pressable accessibilityRole="button" onPress={()=>navigation.navigate(status === 'authenticated' ? 'OrganizerStudio' : 'Login')} style={styles.storeShortcut}><Text style={styles.storeShortcutText}>Host an event ›</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>status==='authenticated'?navigation.navigate('SellerStudio'):navigation.navigate('Login',{returnTo:'SellerStudio'})} style={styles.storeShortcut}><Text style={styles.storeShortcutText}>My stores ›</Text></Pressable></View>
          </View> : null}
          {!filtered?<DiscoverActivity navigation={navigation} {...activity}/>:null}
          {!filtered?<View style={styles.sectionBlock}><SectionHeading title="Make the most of your plans"/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickFilters}>
            <Pressable accessibilityRole="button" style={styles.quickChip} onPress={()=>navigation.navigate('EventCompare')}><Text style={styles.quickText}>Compare events</Text></Pressable>
            <Pressable accessibilityRole="button" style={styles.quickChip} onPress={()=>navigation.navigate('EventRecommendations')}><Text style={styles.quickText}>Event picks</Text></Pressable>
            <Pressable accessibilityRole="button" style={styles.quickChip} onPress={()=>navigation.navigate('EventPlanner')}><Text style={styles.quickText}>Plan events</Text></Pressable>
            <Pressable accessibilityRole="button" style={styles.quickChip} onPress={()=>navigation.navigate('Concierge')}><Text style={styles.quickText}>Ask concierge</Text></Pressable>
          </ScrollView></View>:null}
          {!filtered&&(state.home.sponsored??[]).some(row=>row.sponsored)?<View style={styles.sectionBlock}><SectionHeading title="Sponsored events"/><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.teaserRail}>{(state.home.sponsored??[]).filter(row=>row.sponsored).slice(0,6).map(row=><View key={row.campaignId} style={{gap:4}}><LabelPill label="Sponsored" tone="cream"/><FeaturedEventCard event={row.event} onPress={()=>navigation.navigate('EventDetail',{eventId:row.event.id})}/></View>)}</ScrollView></View>:null}
          {filtered ? <View style={styles.activeFilterBanner}>
            <Text style={styles.activeFilterLabel}>{activeCount?activeCount+' active filters':'All events worldwide'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Clear all event filters" onPress={resetFilters}><Text style={styles.clearFilterLabel}>Clear all</Text></Pressable>
          </View> : null}

          {!filtered?state.home.categories.filter(c=>state.home.upcoming.some(e=>e.categorySlug===c.slug)).slice(0,5).map(c=><View key={c.slug} style={styles.sectionBlock}><SectionHeading title={c.name} action="See all" onAction={()=>browse(c.slug)}/><EventPreviewSection events={state.home.upcoming.filter(e=>e.categorySlug===c.slug).slice(0,6)} onOpen={e=>navigation.navigate('EventDetail',{eventId:e.id})}/></View>):null}
          {filtered?<SectionHeading title="Matching events" subtitle={searchTotal!==null?searchTotal+' events':undefined}/>:null}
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
        !filtered || searchBusy || searchError ? null : <View style={styles.filterEmpty}>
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
    <DiscoverFilterSheet visible={filterOpen} filters={activeFilters} categories={state.home.categories}
      countries={countries} onClose={()=>setFilterOpen(false)} onApply={next=>{
        setSearch(next.q);setCategory(next.category || 'all')
        setAdvanced({country:next.country,city:next.city,mode:next.mode,price:next.price,when:next.when,sort:next.sort??''})
        setFilterOpen(false)
        listRef.current?.scrollToOffset({offset:0,animated:true})
      }} />
    </View>
  )
}

function EventPreviewSection({events,onOpen}:{events:DiscoveryEventCard[];onOpen:(event:DiscoveryEventCard)=>void}){
 const styles=useAdaptiveStyles(baseStyles),layout=eventSectionLayout(events.length)
 if(layout==='empty')return null
 if(layout==='landscape')return <View>{events.map(event=><EventRow key={event.id} event={event} featured onPress={()=>onOpen(event)}/>)}</View>
 return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.teaserRail}>{events.map(event=><FeaturedEventCard key={event.id} event={event} onPress={()=>onOpen(event)}/>)}</ScrollView>
}

function FeaturedEventCard({ event, onPress }: { event: DiscoveryEventCard; onPress: () => void }) {
 const styles=useAdaptiveStyles(baseStyles)
 const {fontScale}=useWindowDimensions(),scale=Math.max(1,fontScale)
  return <Pressable style={({pressed}) => [styles.featuredCard,{height:104+36+Math.ceil(94*scale)}, pressed && styles.cardPressed]}
    onPress={onPress} accessibilityRole="button" accessibilityLabel={'View featured event ' + event.title}>
    <DiscoveryArtwork uri={event.coverImageUrl} title={event.title} style={styles.featuredImage}/>
    <View style={styles.featuredBody}>
      <Text style={styles.featuredMeta} numberOfLines={1}>{formatDate(event.startsAt)} · {discoveryLocation(event)}</Text>
      <Text style={[styles.featuredTitle,{height:Math.ceil(36*scale)}]} numberOfLines={2} ellipsizeMode="tail">{event.title}</Text>
      <Text style={styles.featuredOrg} numberOfLines={1}>{event.org.name}</Text>
      <View style={styles.featuredBottom}><Text style={styles.featuredAction}>Details ›</Text><Text style={styles.featuredPrice} numberOfLines={1}>{discoveryPriceLabel(event.ticketTypes??[],formatMinor)}</Text></View>
    </View>
  </Pressable>
}

function LiveNowCard({ event, onPress }: { event: DiscoveryHome['liveNow'][number]; onPress: () => void }) {
 const styles=useAdaptiveStyles(baseStyles),{fontScale}=useWindowDimensions()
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
      <DiscoveryArtwork uri={event.coverImageUrl} title={event.title} kind="live" style={styles.livePoster}/>
      <View style={styles.liveCardBody}>
        <Text style={[styles.liveCardTitle,{height:textSlot(2,17,fontScale)}]} numberOfLines={2} ellipsizeMode="tail">
          {event.title}
        </Text>
        <Text style={[styles.liveCardMeta,{height:textSlot(1,17,fontScale)}]} numberOfLines={1}>
          {event.org.name} · {event.mode === 'HYBRID' ? 'Hybrid' : 'Online'}
        </Text>
        <Text style={[styles.liveWatch,{height:textSlot(1,18,fontScale)}]} numberOfLines={1}>Watch ›</Text>
      </View>
    </Pressable>
  )
}

// Image-led landscape cards inspired by the owner's reference. All captions,
// locations, prices and destinations are sourced from the actual event.
function EventRow({event,onPress,featured=false,artworkTone=0}:{event:DiscoveryEventCard;onPress:()=>void;featured?:boolean;artworkTone?:number}){
 const styles=useAdaptiveStyles(baseStyles),{fontScale}=useWindowDimensions()
 const priceLabel=discoveryPriceLabel(event.ticketTypes??[],formatMinor)
 const tone=['#0a685f','#18536e','#a13f58'][artworkTone%3]!
 return <Pressable style={({pressed})=>[styles.referenceEvent,{minHeight:Math.max(154,Math.ceil(112*fontScale)+44)},pressed&&styles.cardPressed]} onPress={onPress} accessibilityRole="button" accessibilityLabel={(featured?'View featured event ':'Open event ')+event.title+', '+priceLabel}>
  <DiscoveryArtwork uri={event.coverImageUrl} title={event.title} style={StyleSheet.absoluteFillObject}/>
  <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
   <Svg width="100%" height="100%" viewBox="0 0 400 200" preserveAspectRatio="none">
    <Defs><LinearGradient id="event-shade" x1="0%" y1="100%" x2="100%" y2="0%"><Stop offset="0" stopColor="#07151d" stopOpacity="1"/><Stop offset=".56" stopColor="#07151d" stopOpacity=".78"/><Stop offset="1" stopColor={tone} stopOpacity=".19"/></LinearGradient></Defs>
    <Rect width="400" height="200" fill="url(#event-shade)"/>
   </Svg>
  </View>
  <View style={styles.referenceEventContent}>
   <Text style={styles.referenceMode} numberOfLines={1}>{event.mode==='VIRTUAL'||event.mode==='ONLINE'?'ONLINE EVENT':event.mode==='HYBRID'?'HYBRID EVENT':'IN PERSON'}</Text>
   <Text style={[styles.referenceEventTitle,{height:Math.ceil(48*Math.max(1,fontScale))}]} numberOfLines={2} ellipsizeMode="tail">{event.title}</Text>
   <Text style={styles.referenceEventMeta} numberOfLines={1}>{formatDate(event.startsAt)} · {discoveryLocation(event)}</Text>
   <View style={styles.referenceEventBottom}><View style={styles.referenceEventIdentity}><Text style={styles.referenceOrganizer} numberOfLines={1}>{event.org.name}</Text><Text style={styles.referencePrice} numberOfLines={1}>{priceLabel}</Text></View><View style={styles.referenceJoin}><Text style={styles.referenceJoinText}>View event ›</Text></View></View>
  </View>
 </Pressable>
}

const baseStyles=StyleSheet.create({
  referenceFeed:{marginBottom:12},referenceEvent:{position:'relative',borderRadius:16,overflow:'hidden',backgroundColor:'#102b34',marginBottom:8,justifyContent:'flex-end'},referenceEventContent:{padding:12,gap:4},referenceMode:{color:'#b7f5e9',fontSize:10,fontWeight:'800',letterSpacing:.7},referenceEventTitle:{color:'#fff',fontSize:19,lineHeight:24,fontWeight:'800'},referenceEventMeta:{color:'#e6f3f2',fontSize:12,lineHeight:17},referenceEventBottom:{flexDirection:'row',alignItems:'center',gap:8,marginTop:2},referenceEventIdentity:{flex:1,minWidth:0},referenceOrganizer:{color:'#e6f3f2',fontSize:12,lineHeight:16},referencePrice:{color:'#c6f6dd',fontSize:12,lineHeight:17,fontWeight:'700'},referenceJoin:{backgroundColor:'#e1f7ef',borderRadius:22,paddingHorizontal:12,minHeight:44,alignItems:'center',justifyContent:'center'},referenceJoinText:{color:'#073e3b',fontSize:12,fontWeight:'800'},
  searchBar:{flexDirection:'row',alignItems:'center',gap:7,marginBottom:5},
  stickyControls:{backgroundColor:theme.colors.bg,paddingHorizontal:12,paddingTop:6,paddingBottom:4,borderBottomWidth:1,borderColor:theme.colors.border,zIndex:2},
  discoveryWelcome:{position:'relative',overflow:'hidden',borderRadius:20,backgroundColor:mobileDesign.forestDeep,padding:14,marginBottom:12,gap:10},
  welcomeCopy:{gap:4},welcomeKicker:{color:'#b7f5e9',fontSize:10,lineHeight:15,fontWeight:'700',letterSpacing:.9},
  welcomeTitle:{color:'#fff',fontSize:25,lineHeight:30,fontWeight:'800',letterSpacing:-.65},
  welcomeSubtitle:{color:'#e3f2ec',fontSize:13,lineHeight:19},
  welcomeAction:{alignSelf:'flex-start',minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:12,backgroundColor:'#c6f6dd'},
  welcomeActionText:{color:'#073e3b',fontSize:13,fontWeight:'800'},
  heroBlock:{marginBottom:10},heroMedia:{height:180,borderRadius:18,overflow:'hidden',backgroundColor:mobileDesign.forest},
  heroCaption:{position:'absolute',bottom:0,left:0,right:0,backgroundColor:'rgba(11,21,27,.82)',padding:12,gap:3},
  heroTag:{fontSize:11,fontWeight:'700',color:'#b7f5e9'},heroOverlayTitle:{fontSize:19,lineHeight:24,fontWeight:'800',color:'#fff'},heroCta:{fontSize:13,fontWeight:'700',color:'#b7f5e9'},
  teaserRail:{gap:8,paddingRight:8},
  list: { backgroundColor: theme.colors.bg },
  listContent: { paddingHorizontal: mobileDesign.layout.edge, paddingTop: 8, paddingBottom: 24 },
  introRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  introLabel: { color: theme.colors.primary, fontSize: 12, letterSpacing: 1.7, fontWeight: '700', marginBottom: 6 },
  introTitle: { color: theme.colors.text, fontSize: 24, fontWeight: '700', letterSpacing: -1.0 },
  liveShortcut: { backgroundColor: '#f9eeee', borderRadius: 100, paddingHorizontal: 13, minHeight: 44, justifyContent: 'center' },
  liveShortcutText: { color: '#a73530', fontSize: 12, fontWeight: '700', letterSpacing: .2 },
  hero: { backgroundColor: '#e9f7f2', borderRadius: 12, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 2, marginBottom: 8, overflow: 'hidden' },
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
  heroControls: { flexDirection:'row',flexWrap:'wrap',alignItems:'center',marginTop:0,gap:2 },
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
  shortcutCard:{width:'48.5%',backgroundColor:mobileDesign.white,borderRadius:16,borderWidth:1,borderColor:mobileDesign.border,padding:10,gap:8,minHeight:68,flexDirection:'row',alignItems:'center'},
  shortcutCopy:{flex:1,minWidth:0,gap:2},
  shortcutFull:{width:'100%'},
  shortcutTitle:{fontSize:15,lineHeight:20,fontWeight:'700',color:mobileDesign.ink},
  shortcutDetail:{fontSize:12,lineHeight:17,color:mobileDesign.inkMuted},
  shortcutGlyph:{alignItems:'flex-end',marginTop:2},
  storeShortcutRow:{flexDirection:'row',gap:8,alignItems:'center',marginTop:6},
  storeShortcut:{flex:1,minHeight:44,justifyContent:'center',alignItems:'center',paddingHorizontal:6,borderRadius:10,backgroundColor:mobileDesign.mintSoft},
  storeShortcutText:{fontSize:13,fontWeight:'700',color:mobileDesign.emerald},
  searchField: { flex:1,minWidth:0,flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, minHeight: 44, marginBottom: 0, paddingHorizontal: 10, shadowColor:mobileDesign.shadow,shadowOpacity:.04,shadowRadius:10,shadowOffset:{width:0,height:4},elevation:1 },
  searchIcon: { fontSize: 26, color: theme.colors.primary, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text, paddingVertical: 6 },
  clearSearch: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearSearchText: { color: theme.colors.textMuted, fontSize: 25 },
  filterControls:{flexDirection:'row',alignItems:'center',gap:7,marginBottom:6},
  filterButton:{minHeight:44,borderRadius:12,backgroundColor:theme.web.tealSoft,borderColor:theme.colors.primary,borderWidth:1,paddingHorizontal:14,justifyContent:'center'},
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
  categoryScroll: { marginBottom: 2 },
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
  featuredCard: { width:156,borderRadius: 18, backgroundColor: '#fff', borderWidth:1,borderColor:theme.colors.border, overflow: 'hidden' },
  featuredImage: { width: '100%',height:104 },
  featuredTint: { position:'absolute',left:0,right:0,top:0,bottom:0,backgroundColor:'rgba(3,20,29,.56)' },
  featuredChip:{position:'absolute',top:14,left:14,backgroundColor:'#101b25bf',borderRadius:18,paddingHorizontal:12,paddingVertical:8,borderWidth:1,borderColor:'#ffffff55'},
  featuredBody: {padding:8,flex:1,minHeight:0},
  featuredLabel: {fontSize: 12,fontWeight: '700',color:'#fff',letterSpacing:1.1},
  featuredTitle: {color:theme.colors.text,fontWeight:'700',fontSize:13,lineHeight:18,marginTop:3},
  featuredMeta:{color:theme.colors.primaryDark,fontSize: 12,lineHeight:16,marginTop:3},
  featuredOrg:{color:theme.colors.textMuted,fontSize: 12,lineHeight:16,marginTop:4},
  featuredBottom:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderTopWidth:1,borderTopColor:theme.colors.border,marginTop:'auto',paddingTop:7},
  featuredPrice:{color:theme.colors.primaryDark,fontWeight: '700',fontSize: 12,lineHeight:18,flexShrink:1,textAlign:'right'},
  featuredAction:{color:theme.colors.primaryDark,fontWeight:'800',fontSize: 12},
  filterEmpty: { alignItems: 'center', padding: theme.spacing.xxl, backgroundColor: theme.colors.card, borderRadius: theme.radius.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl, backgroundColor: theme.colors.bg },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerAction: { width:44,minHeight:44,alignItems:'center',justifyContent:'center' },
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
  liveCardTitle: { color: theme.colors.text, fontSize: 12,lineHeight:17, fontWeight: '700' },
  liveCardMeta: { color: theme.colors.textMuted, fontSize: 12,lineHeight:17, marginTop: 2 },
  liveWatch: { lineHeight:18,color: theme.colors.primaryDark, fontWeight: '700', fontSize: 12, marginTop: theme.spacing.xs },
  card: {
    flexDirection:'row',alignItems:'center',
    backgroundColor: theme.colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.lg,
    overflow: 'hidden',
  },
  cardPressed: { opacity: 0.85 },
  poster: { width:92,height:92 },
  posterTopLabel:{position:'absolute',top:13,left:13,backgroundColor:'#091c2fae',borderRadius:10,paddingHorizontal:10,paddingVertical:7,borderWidth:1,borderColor:'#ffffff3c'},
  posterTopText:{fontSize: 12,color:'#ffffff',fontWeight: '700',letterSpacing:1},
  eventTextRow:{flexDirection:'row',alignItems:'center',gap:10},
  arrowBox:{width:38,height:38,borderRadius:13,backgroundColor:mobileDesign.mintSoft,justifyContent:'center',alignItems:'center'},
  arrowText:{fontSize:21,fontWeight:'800',color:mobileDesign.emerald},
  eventPosterWrap: {position:'relative',backgroundColor:'#0d5349',width:92,height:92,borderRadius:10,overflow:'hidden',marginLeft:8},
  eventPosterShade:{position:'absolute',left:0,right:0,bottom:0,height:46,backgroundColor:'#091b28a8'},
  eventPosterInfo:{position:'absolute',left:12,bottom:11},
  eventPosterInfoText:{color:'#fff',fontWeight:'800',fontSize: 12},
  posterPlaceholder: { backgroundColor: theme.colors.primaryDark, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.sm },
  posterPlaceholderText: { color: '#ffffff', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  cardBody:{padding:9,flex:1,minWidth:0},
  eventDate:{color:theme.colors.primaryDark,fontSize:12,fontWeight:'600',lineHeight:18,marginBottom:6},
  cardFooter:{flexDirection:'row',flexWrap:'wrap',gap:10,justifyContent:'space-between',alignItems:'center',marginTop:10},
  modeBadge:{backgroundColor:'#edf7f4',paddingHorizontal:11,paddingVertical:7,borderRadius:18,borderWidth:1,borderColor:theme.colors.border},
  modeText:{fontSize: 12,color:theme.colors.primary,fontWeight:'800'},
  title: { color: theme.colors.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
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
