'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Search, SlidersHorizontal, Radio, MapPin, TrendingUp, X, ArrowRight, Wand2,
  Church, Music, Presentation, Wrench, Code2, Heart, Users, Sparkles as SparklesIcon,
  PartyPopper, Activity, Smartphone, QrCode, CalendarCheck, Building2,
  CalendarDays, ChevronRight, Monitor, Globe2, Film, UsersRound, ArrowUpRight, Pause, Play, ListChecks, Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { api, qs } from '../api'
import { navigate, type Route } from '../router'
import { dateShort, humanize } from '../format'
import { EventCard, EventCardSkeleton, EmptyState, priceLabel, type EventCardData } from '../components/EventCard'
import { AiSearchPanel } from '../components/AiSearchPanel'
import { ForYouRail } from '../components/ForYouRail'
import { PlannerPanel } from '../components/PlannerPanel'
import { usePortal } from '../store'
import { countryLabel } from '../lib/global-locations'
import { DiscoveryCountryPicker } from '../components/DiscoveryCountryPicker'
import { HeroSpotlight } from '../components/HeroSpotlight'
import { DiscoverActivity } from '../components/DiscoverActivity'
import { useToast } from '@/hooks/use-toast'
import { comparePath, parseCompareIds } from '@/server/public-event-compare'

interface Category {
  slug: string
  name: string
  icon: string
  color?: string | null
}

interface HomePayload {
  featured: EventCardData[]
  upcoming: EventCardData[]
  liveNow: EventCardData[]
  categories: Category[]
  cities: string[]
  sponsored: { campaignId: string; event: EventCardData; sponsored: boolean }[]
  stats: { upcomingEvents: number; organizers: number; liveNow: number }
}

/** Editorial stories, not fabricated events; the event tile always uses DB data. */
const HERO_STORIES = [
  {
    kicker: 'Your world. Your next experience.',
    line: 'The world is happening.',
    accent: "You're invited.",
    description: 'Find concerts, conferences and communities worth showing up for. Join online or in person, wherever you are.',
    label: 'Explore real events',
  },
  {
    kicker: 'More connection. Fewer borders.',
    line: 'Your front row can be anywhere.',
    accent: 'Explore online.',
    description: 'Discover virtual and hybrid events you can join from your own city, home or wherever life takes you.',
    label: 'Online experiences',
  },
  {
    kicker: 'A stage for every community.',
    line: 'Bring your people together.',
    accent: 'Make it an event.',
    description: 'Build an event page, introduce your lineup and invite your audience to be part of something memorable.',
    label: 'Host an event',
  },
] as const

const WHEN_CHIPS = [
  { value: '', label: 'Any date' },
  { value: 'TODAY', label: 'Today' },
  { value: 'THIS_WEEK', label: 'This week' },
  { value: 'THIS_WEEKEND', label: 'This weekend' },
  { value: 'LIVE_NOW', label: 'Live now' },
]

// Category icons from the DB (`icon` slug) → lucide components, tinted with each category's brand color.
const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  church: Church,
  music: Music,
  presentation: Presentation,
  wrench: Wrench,
  code: Code2,
  heart: Heart,
  users: Users,
  sparkles: SparklesIcon,
  'party-popper': PartyPopper,
  activity: Activity,
}

const EMPTY_FILTERS = { q: '', category: '', country: '', city: '', mode: '', price: '', when: '',sort: '' }

/** Animated number for hero stats (respects prefers-reduced-motion). */
function useCountUp(target: number | null, durationMs = 900): number {
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (target === null || target === 0 ||
        (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      // Schedule instead of synchronously cascading state updates from an effect.
      const raf = requestAnimationFrame(() => setValue(target ?? 0))
      return () => cancelAnimationFrame(raf)
    }
    let raf = 0
    const start = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs)
      const eased = 1 - Math.pow(1 - p, 3)
      setValue(Math.round(target * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs])
  return value
}

const HOW_IT_WORKS = [
  {
    icon: Search,
    title: 'Find your gathering',
    body: 'Search by category, city or date. Save what you love and follow organizers you trust.',
  },
  {
    icon: Smartphone,
    title: 'Book free or paid events',
    body: 'RSVP to free events or use an available payment method at checkout. Paid transactions are only enabled in supported regions.',
  },
  {
    icon: QrCode,
    title: 'Scan & step in',
    body: 'Your QR ticket works at the gate — or watch live online with a protected virtual pass.',
  },
]

/**
 * R19 — compact horizontal promo card for the sponsored rail. The old portrait
 * EventCard here put a ~520px-tall banner at mobile widths; a promo row (small
 * thumb + one-line title + date/city/price) reads like a native ad, stays
 * honest with its "Promoted" label and keeps the home page compact.
 */
function SponsoredCard({ event, index }: { event: EventCardData; index: number }) {
  const [imgFailed, setImgFailed] = useState(false)
  return (
    <Card
      role="link"
      tabIndex={0}
      aria-label={`View promoted event: ${event.title}`}
      className="ievx-card-hover ievx-event-card group flex-row items-stretch gap-0 overflow-hidden rounded-2xl border-border/70 bg-card py-0 cursor-pointer"
      style={{ animationDelay: `${Math.min(index * 40, 320)}ms` }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          navigate(`/event/${event.slug}`)
        }
      }}
      onClick={() => navigate(`/event/${event.slug}`)}
    >
      <div className="relative w-24 shrink-0 overflow-hidden bg-muted sm:w-36">
        {event.coverImageUrl && !imgFailed ? (
          <img
            src={event.coverImageUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/15 via-accent/20 to-primary/5 p-1.5 text-center">
            <span className="line-clamp-3 text-[10px] font-semibold text-foreground/70">{event.title}</span>
          </div>
        )}
        <span className="absolute left-1.5 top-1.5 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-foreground shadow">Promoted</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-3">
        <p className="truncate text-sm font-semibold leading-snug group-hover:text-primary">{event.title}</p>
        {event.org?.name && (
          <p className="truncate text-xs text-muted-foreground">{event.org.name}{event.org.verifiedAt ? ' · Verified' : ''}</p>
        )}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {dateShort(event.startsAt)}
          {event.city && (
            <>
              <MapPin className="ml-1 h-3.5 w-3.5 shrink-0" aria-hidden />
              {event.city}
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <Badge variant="outline" className="gap-1 text-[10px] capitalize">
            {event.mode === 'VIRTUAL' ? <Monitor className="h-3 w-3" /> : event.mode === 'HYBRID' ? <Radio className="h-3 w-3" /> : <MapPin className="h-3 w-3" />}
            {humanize(event.mode ?? 'Physical')}
          </Badge>
          <span className="text-sm font-bold text-primary">{priceLabel(event)}</span>
        </div>
      </div>
      <div className="flex items-center pr-3">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
      </div>
    </Card>
  )
}

export default function Discover({ route }: { route: Route }) {
  const { user } = usePortal()
  const { toast } = useToast()
  const [compareIds, setCompareIds] = useState<string[]>([])
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('ievx-event-compare-v1')
      if (!stored) return
      const value: unknown = JSON.parse(stored)
      if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
        const ids = parseCompareIds(value.join(','))
        setCompareIds(ids)
      }
    } catch { /* Comparison still works if storage is unavailable. */ }
  }, [])
  useEffect(() => {
    try { window.localStorage.setItem('ievx-event-compare-v1', JSON.stringify(compareIds)) }
    catch { /* Store only public event IDs, and allow private browsing. */ }
  }, [compareIds])

  const toggleCompare = (id: string) => {
    if (compareIds.includes(id)) {
      setCompareIds(compareIds.filter((item) => item !== id))
    } else if (compareIds.length >= 3) {
      toast({ title: 'Three events selected', description: 'Remove one before adding another event to your comparison.' })
    } else {
      setCompareIds([...compareIds, id])
    }
  }
  const comparison = (event: EventCardData) => ({
    selected: compareIds.includes(event.id),
    onToggle: () => toggleCompare(event.id),
  })
  const [home, setHome] = useState<HomePayload | null>(null)
  const [items, setItems] = useState<EventCardData[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)
  const [homeError, setHomeError] = useState(false)
  const [homeRetry, setHomeRetry] = useState(0)
  const [browseAll, setBrowseAll] = useState(false)
  const isSearch = route.segments[0] === 'search'
  const searchQuery = route.query.get('q') ?? ''

  const statEvents = useCountUp(home?.stats.upcomingEvents ?? null)
  const statOrgs = useCountUp(home?.stats.organizers ?? null)
  const statLive = useCountUp(home?.stats.liveNow ?? null)

  const [filters, setFilters] = useState({ ...EMPTY_FILTERS, q: searchQuery })
  const [countries, setCountries] = useState<{ code: string; count: number }[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [attendeeTimeZone, setAttendeeTimeZone] = useState('UTC')
  useEffect(() => {
    try { setAttendeeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') } catch { /* UTC fallback */ }
    const controller = new AbortController()
    void api.get<{ countries: { code: string; count: number }[]; categories: Category[] }>('/discovery/locations', { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) { setCountries(data.countries); setCategories(data.categories) } })
      .catch(() => { /* Discovery still works if region suggestions cannot load. */ })
    return () => controller.abort()
  }, [])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [plannerOpen, setPlannerOpen] = useState(false)
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroPlaying, setHeroPlaying] = useState(true)
  const [heroPausedByInteraction, setHeroPausedByInteraction] = useState(false)
  useEffect(() => {
    if (!heroPlaying || heroPausedByInteraction) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches) return
    const interval = window.setInterval(() => {
      if (!document.hidden) setHeroIndex((previous) => (previous + 1) % HERO_STORIES.length)
    }, 6500)
    return () => window.clearInterval(interval)
  }, [heroPlaying, heroPausedByInteraction])
  const heroStory = HERO_STORIES[heroIndex]


  useEffect(() => {
    setFilters((f) => ({ ...f, q: searchQuery }))
    setPage(1)
  }, [searchQuery])

  useEffect(() => {
    if (isSearch) return
    const controller = new AbortController()
    setHomeError(false)
    void api.get<HomePayload>('/discovery/home', { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return
      setHome(data)
    }).catch(() => {
      if (!controller.signal.aborted) setHomeError(true)
    })
    return () => controller.abort()
  }, [isSearch, homeRetry])

  const filterKey = useMemo(() => JSON.stringify(filters), [filters])

  const loadList = useCallback(
    async (targetPage: number, signal: AbortSignal) => {
      setLoading(true)
      setListError(null)
      if (targetPage === 1) setItems(null)
      try {
        const result = await api.get<{ items: EventCardData[]; total: number }>(
          '/events' + qs({
            ...filters,sort:filters.sort.startsWith('price:')?'price':filters.sort,currency:filters.sort.startsWith('price:')?filters.sort.slice(6):'', mode: filters.mode === 'ONLINE' ? '' : filters.mode,
            access: filters.mode === 'ONLINE' ? 'ONLINE' : '',
            timezone: attendeeTimeZone, page: targetPage, pageSize: 12,
          }),
          { signal },
        )
        if (signal.aborted) return
        // A "load more" action MUST append, not replace the visible first page.
        setItems((previous) => {
          if (targetPage === 1) return result.items
          const seen = new Set((previous ?? []).map((event) => event.id))
          return [...(previous ?? []), ...result.items.filter((event) => !seen.has(event.id))]
        })
        setTotal(result.total)
      } catch {
        if (signal.aborted) return
        setListError('We could not load events. Check your connection and try again.')
        if (targetPage === 1) {
          setItems([])
          setTotal(0)
        }
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    },
    [filterKey, attendeeTimeZone],
  )

  const browsing = isSearch || browseAll || Boolean(filters.category || filters.country || filters.city || filters.mode || filters.price || filters.when || filters.q || filters.sort)

  useEffect(() => {
    if (!browsing) return
    const controller = new AbortController()
    void loadList(page, controller.signal)
    return () => controller.abort() // stale search results must never replace newer filters
  }, [browsing, filterKey, page, loadList, retryKey])

  const applyFilter = (key: keyof typeof filters, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }))
    setPage(1)
  }

  const clearFilters = () => {
    setFilters({ ...EMPTY_FILTERS })
    setPage(1)
    setBrowseAll(false)
    setFiltersOpen(false)
    setListError(null)
    if (isSearch) navigate('/', { replace: true })
  }

  const sortOptions=[{value:'newest',label:'Recently added'},{value:'price:GHS',label:'Lowest price (₵)'},{value:'price:USD',label:'Lowest price (USD)'},{value:'price:EUR',label:'Lowest price (EUR)'},{value:'price:GBP',label:'Lowest price (GBP)'}]
  const activeFilters: { key: keyof typeof filters; label: string }[] = [
    ...(filters.q ? [{ key: 'q' as const, label: 'Search: ' + filters.q }] : []),
    ...(filters.country ? [{ key: 'country' as const, label: countryLabel(filters.country) }] : []),
    ...(filters.city ? [{ key: 'city' as const, label: 'City: ' + filters.city }] : []),
    ...(filters.category ? [{ key: 'category' as const, label: (home?.categories ?? categories).find((c) => c.slug === filters.category)?.name ?? filters.category }] : []),
    ...(filters.mode ? [{ key: 'mode' as const, label: filters.mode === 'ONLINE' ? 'Online & hybrid' : humanize(filters.mode) }] : []),
    ...(filters.price ? [{ key: 'price' as const, label: filters.price === 'FREE' ? 'Free entry' : 'Paid entry' }] : []),
    ...(filters.sort ? [{key:'sort' as const,label:sortOptions.find(s=>s.value===filters.sort)?.label??filters.sort}] : []),
    ...(filters.when ? [{ key: 'when' as const, label: WHEN_CHIPS.find((chip) => chip.value === filters.when)?.label ?? filters.when }] : []),
  ]

  const dismissFilter = (key: keyof typeof filters) => {
    applyFilter(key, '')
    if (key === 'q' && isSearch) navigate('/', { replace: true })
  }

  const sponsoredEvents = home?.sponsored ?? []
  // Featured (or first upcoming) gathering powers the hero CTA.
  const heroEvents = Array.from(new Map([...(home?.featured??[]),...(home?.upcoming??[])].map(e=>[e.id,e])).values()).slice(0,3)
  const primaryEvent = heroEvents[heroIndex%Math.max(1,heroEvents.length)]
  const referenceEvents=Array.from(new Map([...(home?.featured??[]),...(home?.upcoming??[])].map(event=>[event.id,event])).values()).slice(0,3)
  const otherFeatured = (home?.featured ?? []).filter((event) => event.id !== primaryEvent?.id)

  return (
    <div>
      {/* Search + filters */}
      <section id="browse" className="ievx-discovery-search z-20 sticky top-14">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2.5 sm:px-6">
          <form
            className="flex min-w-[140px] flex-1 items-center"
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              const input = e.currentTarget.elements.namedItem('q') as HTMLInputElement
              const query = input.value.trim()
              applyFilter('q', query)
              if (query) navigate(`/search?q=${encodeURIComponent(query)}`, { replace: true })
              else if (isSearch) navigate('/', { replace: true })
            }}
          >
            <div className="relative w-full max-w-[480px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                name="q"
                defaultValue={filters.q}
                key={filters.q}
                type="search"
                placeholder="Search events or cities"
                aria-label="Search events"
                className="h-12 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-base text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </form>

          <div className="hidden sm:block">
            <DiscoveryCountryPicker countries={countries} value={filters.country} onChange={value=>applyFilter('country',value)} label="Discover events by country" compact/>
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <div className="hidden flex-wrap items-center gap-1 xl:flex">
              <button
                type="button"
                onClick={() => navigate('/live')}
                className="relative rounded-full border border-destructive/30 bg-destructive/5 px-3.5 py-1.5 pr-5 text-xs font-semibold text-destructive ievx-press"
              >
                <span className="efx-badge-ping__ping" aria-hidden style={{ width: 8, height: 8, top: 'calc(50% - 4px)', right: 6 }} />
                <span className="efx-badge-ping__dot" aria-hidden style={{ width: 8, height: 8, top: 'calc(50% - 4px)', right: 6 }} />
                <span className="relative">Live now</span>
              </button>
            </div>
            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="rounded-full" aria-label="Open event filters">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Filters</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[min(100vw,400px)] overflow-y-auto">
                <SheetHeader>
                  <SheetTitle>Refine events</SheetTitle>
                </SheetHeader>
                <div className="space-y-5 px-4 pb-8">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Country / region</p>
                    <DiscoveryCountryPicker countries={countries} value={filters.country} onChange={value=>applyFilter('country',value)} label="Country or worldwide"/>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Category</p>
                    <Select value={filters.category || 'any'} onValueChange={(v) => applyFilter('category', v === 'any' ? '' : v)}>
                      <SelectTrigger aria-label="Category"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">All categories</SelectItem>
                        {(home?.categories ?? categories).map((c) => (
                          <SelectItem key={c.slug} value={c.slug}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">City</p>
                    <input
                      value={filters.city}
                      onChange={(e) => applyFilter('city', e.target.value)}
                      placeholder="e.g. Accra, London, Tokyo"
                      aria-label="City filter"
                      className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Format</p>
                    <Select value={filters.mode || 'any'} onValueChange={(v) => applyFilter('mode', v === 'any' ? '' : v)}>
                      <SelectTrigger aria-label="Format"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">In person & online</SelectItem>
                        <SelectItem value="ONLINE">Join from anywhere (online + hybrid)</SelectItem>
                        <SelectItem value="PHYSICAL">In person</SelectItem>
                        <SelectItem value="VIRTUAL">Online only</SelectItem>
                        <SelectItem value="HYBRID">Hybrid</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Price</p>
                    <Select value={filters.price || 'any'} onValueChange={(v) => applyFilter('price', v === 'any' ? '' : v)}>
                      <SelectTrigger aria-label="Price"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Free & paid</SelectItem>
                        <SelectItem value="FREE">Free only</SelectItem>
                        <SelectItem value="PAID">Paid only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sort</p>
                    <Select value={filters.sort||'upcoming'} onValueChange={v=>applyFilter('sort',v==='upcoming'?'':v)}>
                      <SelectTrigger aria-label="Sort events"><SelectValue/></SelectTrigger>
                      <SelectContent><SelectItem value="upcoming">Event start date</SelectItem>{sortOptions.map(s=><SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                    </Select>
                    {filters.sort.startsWith('price:')&&<p className="mt-2 text-xs text-muted-foreground">Only events with active ticket types in the selected currency are included.</p>}
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">When</p>
                    <div className="flex flex-wrap gap-1.5">
                      {WHEN_CHIPS.map((chip) => (
                        <button
                          key={chip.value}
                          onClick={() => applyFilter('when', chip.value)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium ${filters.when === chip.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Button className="w-full rounded-full" onClick={clearFilters}>
                    <X className="mr-1 h-4 w-4" /> Clear all filters
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        {/* Discovery-first navigation: immediate choices before category browsing. */}
        <nav className="ievx-scrollbar mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 pb-2 sm:px-6" aria-label="Explore events">
          {[
            {label:'For you',selected:!browsing,run:clearFilters},
            {label:'All events',selected:browseAll&&activeFilters.length===0,run:()=>{clearFilters();setBrowseAll(true)}},
            {label:'Today',selected:filters.when==='TODAY',run:()=>applyFilter('when',filters.when==='TODAY'?'':'TODAY')},
            {label:'This weekend',selected:filters.when==='THIS_WEEKEND',run:()=>applyFilter('when',filters.when==='THIS_WEEKEND'?'':'THIS_WEEKEND')},
            {label:'Free',selected:filters.price==='FREE',run:()=>applyFilter('price',filters.price==='FREE'?'':'FREE')},
            {label:'Join online',selected:filters.mode==='ONLINE',run:()=>applyFilter('mode',filters.mode==='ONLINE'?'':'ONLINE')},
          ].map(item=><button type="button" key={item.label} aria-pressed={item.selected} onClick={item.run} className={'flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors '+(item.selected?'border-primary bg-primary text-primary-foreground':'border-border bg-card text-muted-foreground hover:border-primary hover:text-primary')}>{item.label}</button>)}
          {(home?.categories??categories).map(c=>{
            const Icon=CATEGORY_ICONS[c.icon]??SparklesIcon
            return <button key={c.slug} type="button" aria-pressed={filters.category===c.slug} onClick={()=>applyFilter('category',filters.category===c.slug?'':c.slug)} className={'flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium '+(filters.category===c.slug?'border-primary bg-primary text-primary-foreground':'border-border bg-card text-muted-foreground hover:border-primary hover:text-primary')}><Icon className="size-3.5" aria-hidden/>{c.name}</button>
          })}
        </nav>
        {browsing && activeFilters.length > 0 && (
          <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-4 pb-3 pt-1 sm:px-6" aria-label="Active search filters">
            <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">Active filters</span>
            {activeFilters.map(({ key, label }) => (
              <button key={key} type="button" className="ievx-active-filter shrink-0" aria-label={'Remove filter: ' + label}
                onClick={() => dismissFilter(key)}>
                <span className="max-w-44 truncate">{label}</span>
                <X className="size-3.5 shrink-0" aria-hidden />
              </button>
            ))}
            {activeFilters.length > 1 && (
              <button type="button" className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:underline" onClick={clearFilters}>Clear all</button>
            )}
          </div>
        )}
      </section>

      {!browsing&&referenceEvents.length>0&&<section aria-label="Explore events" className="mx-auto max-w-6xl px-4 pt-3 sm:px-6"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-extrabold tracking-tight">Explore events</h2><Button variant="ghost" onClick={()=>{setBrowseAll(true);setPage(1)}}>See all <ChevronRight className="size-4"/></Button></div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{referenceEvents.map((event,index)=><ReferenceEventTile key={event.id} event={event} index={index}/>)}</div></section>}
      {/* Public entry: real-world discovery first, real featured media second. */}
      {!browsing && (
        <section className="ievx-home-hero" aria-label="Discover events worldwide">
          <div className="mx-auto max-w-6xl px-4 pt-3 pb-3 sm:px-6 sm:pt-5 sm:pb-5 lg:pt-7 lg:pb-6">
            <div className="ievx-hero-panel" data-hero-story={heroIndex}
              onMouseEnter={() => setHeroPausedByInteraction(true)}
              onMouseLeave={() => setHeroPausedByInteraction(false)}
              onFocusCapture={() => setHeroPausedByInteraction(true)}
              onBlurCapture={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHeroPausedByInteraction(false) }}>
              <div className="ievx-hero-layout">
                <div className="ievx-hero-intro">
                  <div key={heroIndex} className="ievx-hero-story-enter" aria-live="off">
                    <span className="ievx-hero-kicker">
                      <span className="size-2 rounded-full bg-[#7cdec4]" aria-hidden />
                      {primaryEvent?'Discover real events':heroStory.kicker}
                    </span>
                    <h1 className="ievx-hero-title">
                      {primaryEvent?primaryEvent.title:heroStory.line}
                      <span className="ml-1 text-[#b2e7d5] lg:ml-0 lg:block">{primaryEvent?(primaryEvent.city??'Explore the event'):heroStory.accent}</span>
                    </h1>
                    <p className="ievx-hero-copy hidden lg:block">{primaryEvent?(primaryEvent.summary??'View details and tickets.'):heroStory.description}</p>
                  </div>
                  <div className="ievx-hero-cta hidden flex-wrap items-center gap-2.5 lg:flex">
                    <button type="button" className="ievx-hero-action"
                      onClick={() => {
                        setBrowseAll(true)
                        setPage(1)
                        document.getElementById('browse')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }}>
                      Explore events <ArrowRight className="size-4" aria-hidden />
                    </button>
                    <button type="button" className="ievx-hero-action ievx-hero-action-secondary" onClick={() => navigate('/live')}>
                      <Radio className="size-4" aria-hidden /> Watch live
                    </button>
                    <button type="button" className="ievx-hero-text-action" onClick={() => navigate(user ? '/create-org' : '/register')}>
                      Host an event <ArrowUpRight className="size-4" aria-hidden />
                    </button>
                  </div>

                  <div className="ievx-hero-cta flex flex-wrap items-center gap-2 lg:hidden">
                    {primaryEvent ? (
                      <button type="button" className="ievx-hero-action" onClick={() => navigate('/event/' + primaryEvent.slug)} aria-label={'See featured event ' + primaryEvent.title}>View event <ArrowRight className="size-4" aria-hidden /></button>
                    ) : heroIndex === 1 ? (
                      <button type="button" className="ievx-hero-action" onClick={() => { setBrowseAll(true); applyFilter('mode', 'ONLINE') }}>Explore online <ArrowRight className="size-4" aria-hidden /></button>
                    ) : heroIndex === 2 ? (
                      <button type="button" className="ievx-hero-action" onClick={() => navigate(user ? '/create-org' : '/register')}>Host event <ArrowRight className="size-4" aria-hidden /></button>
                    ) : (
                      <button type="button" className="ievx-hero-action" onClick={() => { setBrowseAll(true); setPage(1) }}>Explore events <ArrowRight className="size-4" aria-hidden /></button>
                    )}
                    <button type="button" className="ievx-hero-action ievx-hero-action-secondary" onClick={() => heroIndex === 2 ? navigate('/live') : navigate(user ? '/create-org' : '/register')}>{heroIndex === 2 ? 'Watch live' : 'Host event'}</button>
                  </div>

                  <div className="ievx-hero-story-controls" role="group" aria-label="Homepage highlights">
                    {HERO_STORIES.map((story, i) => (
                      <button key={story.label} type="button" className={i === heroIndex ? 'is-active' : ''}
                        aria-label={'Show highlight ' + (i + 1) + ': ' + story.label}
                        aria-current={i === heroIndex ? 'true' : undefined}
                        onClick={() => setHeroIndex(i)}>
                        <span className="sr-only">{story.label}</span>
                      </button>
                    ))}
                    <button type="button" className="ievx-hero-play-toggle"
                      aria-label={heroPlaying ? 'Pause rotating highlights' : 'Resume rotating highlights'}
                      aria-pressed={!heroPlaying} onClick={() => setHeroPlaying((playing) => !playing)}>
                      {heroPlaying ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
                    </button>
                  </div>

                  <div className="ievx-hero-quick ievx-hero-desktop-quick" aria-label="Quick ways to explore">
                    <button type="button" onClick={() => applyFilter('when', 'TODAY')}>Today</button>
                    <button type="button" onClick={() => applyFilter('when', 'THIS_WEEKEND')}>This weekend</button>
                    <button type="button" onClick={() => applyFilter('price', 'FREE')}>Free events</button>
                    <button type="button" onClick={() => applyFilter('mode', 'ONLINE')}>
                      <Monitor className="size-3.5" aria-hidden /> Join online
                    </button>
                    <button type="button" onClick={() => navigate('/reels')}>
                      <Film className="size-3.5" aria-hidden /> Explore clips
                    </button>
                    <button type="button" className="ievx-mobile-quick" onClick={() => setPlannerOpen(true)}>
                      <CalendarCheck className="size-3.5" aria-hidden /> Plan a weekend
                    </button>
                    <button type="button" className="ievx-mobile-quick" onClick={() => document.getElementById('ai-search')?.scrollIntoView({ behavior: 'smooth' })}>
                      <Wand2 className="size-3.5" aria-hidden /> Find events
                    </button>
                  </div>
                </div>

                {primaryEvent ? (
                  <div key={primaryEvent.id} className="ievx-hero-visual ievx-hero-artwork ievx-hero-visual-enter min-w-0 block">
                    <HeroSpotlight event={primaryEvent} />
                  </div>
                ) : (
                  <div key={heroIndex} className="ievx-hero-visual ievx-hero-visual-enter ievx-hero-no-feature hidden min-w-0 lg:flex">
                    <div className="relative z-10 max-w-sm space-y-4 text-center">
                      <span className="mx-auto grid size-20 place-items-center rounded-3xl border border-white/25 bg-white/10 text-[#c5f9e7]">
                        {heroIndex === 1 ? <Globe2 className="size-11" aria-hidden /> : <UsersRound className="size-11" aria-hidden />}
                      </span>
                      <p className="text-2xl font-extrabold leading-tight">{heroIndex === 1 ? 'Find experiences beyond borders.' : 'Every great community starts somewhere.'}</p>
                      <p className="text-sm leading-relaxed text-[#c9dedc]">{heroIndex === 1 ? 'Explore the actual online and hybrid events in the catalogue.' : 'Your next audience can find you here.'}</p>
                      <button type="button" className="mx-auto inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-5 py-3 text-sm font-bold text-white hover:bg-white/25"
                        onClick={() => heroIndex === 1 ? (setBrowseAll(true), applyFilter('mode', 'ONLINE')) : navigate(user ? '/create-org' : '/register')}>
                        {heroIndex === 1 ? 'Find online events' : 'Get started'} <ArrowUpRight className="size-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="ievx-hero-ticker hidden lg:block" aria-hidden="true">
              <div className="ievx-hero-ticker-track">
                <span>CONCERTS ✦ CONFERENCES ✦ FESTIVALS ✦ WORSHIP ✦ WORKSHOPS ✦ COMMUNITY ✦ </span>
                <span>CONCERTS ✦ CONFERENCES ✦ FESTIVALS ✦ WORSHIP ✦ WORKSHOPS ✦ COMMUNITY ✦ </span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 lg:hidden">
              <Button size="sm" variant="outline" onClick={() => setPlannerOpen(true)}><CalendarCheck className="size-4" aria-hidden /> Plan weekend</Button>
              <Button size="sm" variant="outline" onClick={() => document.getElementById('ai-search')?.scrollIntoView({ behavior: 'smooth' })}><Wand2 className="size-4" aria-hidden /> Find with AI</Button>
            </div>
            {home && (
              <div className="ievx-real-activity" aria-label="Current platform activity">
                <span><CalendarDays className="size-4" aria-hidden /> <strong>{statEvents}</strong> upcoming</span>
                <span><UsersRound className="size-4" aria-hidden /> <strong>{statOrgs}</strong> {statOrgs === 1 ? 'organizer' : 'organizers'}</span>
                <span><Radio className="size-4" aria-hidden /> <strong>{statLive}</strong> live now</span>
                <button type="button" onClick={() => setPlannerOpen(true)}>Plan your weekend <ArrowRight className="size-3.5" aria-hidden /></button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Content */}
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {browsing ? (
          <section aria-label="Search results" aria-busy={loading}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-xl font-bold sm:text-2xl">
                {isSearch && searchQuery ? `Results for “${searchQuery}”` : browseAll && !filters.category && !filters.country && !filters.q ? 'Events worldwide' : 'Browse events'}
              </h2>
              <div className="flex items-center gap-3">
                <p className="text-sm text-muted-foreground" aria-live="polite">{items?.length ?? 0} of {total} events</p>
                <Button variant="ghost" size="sm" className="rounded-full" onClick={clearFilters}>
                  <X className="h-3.5 w-3.5" aria-hidden /> Reset
                </Button>
              </div>
            </div>
            {filters.when && filters.when !== 'LIVE_NOW' && (
              <p className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Globe2 className="size-3.5" aria-hidden />
                Date filters use your local timezone: {attendeeTimeZone.replaceAll('_', ' ')}.
              </p>
            )}
            {listError && (
              <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-foreground">
                <span>{listError}</span>
                <Button size="sm" variant="outline" onClick={() => setRetryKey((value) => value + 1)}>Retry</Button>
              </div>
            )}
            {loading && !items?.length ? (
              <div className="ievx-discovery-grid">
                {Array.from({ length: 8 }).map((_, i) => <EventCardSkeleton key={i} />)}
              </div>
            ) : items && items.length > 0 ? (
              <>
                <div className="ievx-discovery-grid">
                  {items.map((event, i) => <EventCard key={event.id} event={event} index={i} compare={comparison(event)} />)}
                </div>
                {items.length < total && (
                  <div className="mt-7 text-center">
                    <Button variant="outline" size="lg" className="rounded-full px-6" disabled={loading} onClick={() => setPage((p) => p + 1)}>
                      {loading ? 'Loading more events…' : 'Load more events'}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                title="No events match those filters"
                description="Try another country, online format, category or date — or clear the filters to see everything."
                action={<Button className="mt-2 rounded-full" onClick={clearFilters}>Clear filters</Button>}
              />
            )}
          </section>
        ) : (
          <>
            {user && <ForYouRail />}
            {home?.liveNow && home.liveNow.length > 0 && (
              <section className="mb-10" aria-label="Live now">
                <div className="mb-3 flex items-center gap-2">
                  <span className="ievx-live-dot" />
                  <h2 className="text-xl font-bold sm:text-2xl">Happening live</h2>
                  <button
                    type="button"
                    className="efx-underline-slide-link ml-auto"
                    style={{ fontSize: '0.875rem', fontWeight: 600, color: 'inherit', display: 'inline-flex', alignItems: 'center' }}
                    onClick={() => navigate('/live')}
                  >
                    See all
                  </button>
                </div>
                <EventPreviewSection events={home.liveNow} comparison={comparison}/>
              </section>
            )}
            {otherFeatured.length > 0 && (
              <section className="mb-10" aria-label="Featured events">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-bold sm:text-2xl">Featured gatherings</h2>
                  <button
                    type="button"
                    className="efx-underline-slide-link"
                    style={{ fontSize: '0.875rem', fontWeight: 600, color: 'inherit', display: 'inline-flex', alignItems: 'center' }}
                    onClick={() => { setBrowseAll(true); setPage(1) }}
                  >
                    Browse all <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
                <EventPreviewSection events={otherFeatured} comparison={comparison}/>
              </section>
            )}
            <DiscoverActivity />
            <section className="mb-10" aria-label="Upcoming events">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold sm:text-2xl">Coming up</h2>
                <div className="flex items-center gap-2">
                  {user && <Button variant="outline" size="sm" className="rounded-full" onClick={() => navigate('/me?tab=saved')}>Saved events</Button>}
                  <button
                    type="button"
                    className="efx-underline-slide-link"
                    style={{ fontSize: '0.875rem', fontWeight: 600, color: 'inherit', display: 'inline-flex', alignItems: 'center' }}
                    onClick={() => { setBrowseAll(true); setPage(1) }}
                  >
                    Browse all <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              </div>
              {homeError ? (
                <div role="alert" className="ievx-surface flex flex-col items-center gap-3 p-8 text-center">
                  <p className="font-semibold">Upcoming events could not be loaded</p>
                  <p className="text-sm text-muted-foreground">Check your connection and retry.</p>
                  <Button variant="outline" className="rounded-full" onClick={() => setHomeRetry((value) => value + 1)}>Try again</Button>
                </div>
              ) : home === null ? (
                <div className="ievx-discovery-grid">
                  {Array.from({ length: 8 }).map((_, i) => <EventCardSkeleton key={i} />)}
                </div>
              ) : home.upcoming.length > 0 ? (
                <EventPreviewSection events={home.upcoming.slice(0,8)} comparison={comparison}/>
              ) : (
                <EmptyState title="No upcoming events yet" description="Check back soon — organizers are preparing their next gatherings." />
              )}
            </section>

            {home?.categories.filter(c=>home.upcoming.some(e=>e.categorySlug===c.slug)).slice(0,5).map(c=><section key={c.slug} className="mb-7" aria-label={c.name}>
              <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg font-bold sm:text-xl">{c.name}</h2><button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary" onClick={()=>applyFilter('category',c.slug)}>See all <ArrowRight className="size-4" aria-hidden/></button></div>
              <EventPreviewSection events={home.upcoming.filter(e=>e.categorySlug===c.slug).slice(0,6)} comparison={comparison}/>
            </section>)}

            <section id="ai-search" className="mb-8 scroll-mt-32" aria-label="Find events with AI">
              <AiSearchPanel />
            </section>

        {/* Sponsored placements (labelled) — compact native-ad style promo rows */}
        {!browsing && sponsoredEvents.length > 0 && (
          <section className="mb-10" aria-label="Sponsored events">
            <div className="mb-3 flex items-center gap-2">
              <h2 className="text-xl font-bold sm:text-2xl">Promoted for you</h2>
              <Badge variant="secondary" className="text-[10px]">Sponsored</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {sponsoredEvents.map((s, i) => (
                <SponsoredCard key={s.event.id} event={s.event} index={i} />
              ))}
            </div>
          </section>
        )}


            {/* How it works — reassurance for first-time buyers */}
            <section className="mb-10" aria-label="How it works">
              <div className="mb-3 flex items-center gap-2">
                <CalendarCheck className="h-5 w-5 text-primary" aria-hidden />
                <h2 className="text-xl font-bold sm:text-2xl">How iEventPlux works</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {HOW_IT_WORKS.map((step, i) => (
                  <div key={step.title} className="rounded-2xl border border-border/60 bg-card p-4 ievx-card-hover">
                    <div className="mb-2 flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <step.icon className="h-4 w-4" aria-hidden />
                      </span>
                      <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Step {i + 1}</span>
                    </div>
                    <p className="text-sm font-semibold">{step.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Organizer CTA — the two-sided marketplace, made explicit */}
            <section aria-label="For organizers" className="mb-4">
              <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-primary via-primary to-emerald-700 p-3 text-primary-foreground sm:p-5">
                <Building2 className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 opacity-10" aria-hidden />
                <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="max-w-xl">
                    <h2 className="text-xl font-extrabold sm:text-2xl">Organizing a gathering?</h2>
                    <p className="mt-2 text-sm leading-relaxed text-primary-foreground/85">
                      Create an event page, invite your community and manage registrations, tickets,
                      check-in and event updates from one workspace. Payment and streaming options depend on available integrations.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <Button
                      size="lg"
                      className="rounded-full bg-background font-bold text-foreground hover:bg-background/90 ievx-press"
                      onClick={() => navigate(user ? '/create-org' : '/register')}
                    >
                      {user ? 'Create your organization' : 'Start organizing'} <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </div>

      {compareIds.length > 0 && <aside aria-label="Your event comparison shortlist" aria-live="polite"
        className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-[530px] rounded-2xl border border-primary/30 bg-card/95 p-3 shadow-[0_16px_50px_rgba(0,0,0,0.2)] backdrop-blur-xl md:bottom-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ListChecks className="size-5" aria-hidden /></span>
            <span className="min-w-0">
              <strong className="block text-sm">{compareIds.length} of 3 selected</strong>
              <span className="text-xs text-muted-foreground">Compare dates, prices and formats</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="min-h-10 rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:text-destructive" onClick={() => setCompareIds([])}>Clear</button>
            <Button size="sm" className="min-h-10 rounded-xl" disabled={compareIds.length < 2}
              onClick={() => navigate(comparePath(compareIds))}>
              <Check className="size-4" aria-hidden /> Compare now
            </Button>
          </div>
        </div>
      </aside>}

      {/* AI weekend planner — day-by-day itinerary from the live catalogue */}
      <PlannerPanel
        open={plannerOpen}
        onOpenChange={setPlannerOpen}
        cities={home?.cities ?? []}
        categories={(home?.categories ?? categories).map((c) => ({ slug: c.slug, name: c.name }))}
      />
    </div>
  )
}

function EventPreviewSection({events,comparison}:{events:EventCardData[];comparison:(event:EventCardData)=>{selected:boolean;onToggle:()=>void}}){
 if(!events.length)return null
 // Match native Discover: one or two preview items become full-width landscape
 // rows; larger sections become a horizontally swipeable event rail on phones.
 const landscape=events.length<=2
 return <div className={`ievx-discovery-grid ievx-discovery-preview ${landscape?'ievx-discovery-preview--landscape':'ievx-discovery-preview--rail'}`}>{events.map((event,i)=><EventCard key={event.id} event={event} index={i} compare={comparison(event)} responsiveLandscape={landscape}/>)}</div>
}

function ReferenceEventTile({event,index}:{event:EventCardData;index:number}){
 const [failed,setFailed]=useState(false)
 const palette=[['#096e78','#a32d60'],['#13583a','#006a76'],['#972f57','#a64f30']][index%3]!
 return <button type="button" onClick={()=>navigate('/event/'+event.slug)} aria-label={'View event '+event.title} className="group relative flex min-h-[170px] min-w-0 flex-col justify-end overflow-hidden rounded-2xl bg-slate-800 p-3 text-left text-white outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary sm:min-h-[200px]">
  {event.coverImageUrl&&!failed&&<img src={event.coverImageUrl} onError={()=>setFailed(true)} alt="" className="absolute inset-0 h-full w-full object-cover" loading="eager"/>}
  <span aria-hidden className="absolute inset-0" style={{background:'linear-gradient(0deg,rgba(8,16,24,.95),rgba(8,16,24,.24) 62%,transparent),linear-gradient(90deg,'+palette[0]+'99,'+palette[1]+'4d)'}}/>
  <span className="relative mb-auto self-end rounded-full bg-black/50 px-2.5 py-1 text-[10px] font-bold">{event.mode==='ONLINE'||event.mode==='VIRTUAL'?'ONLINE':event.mode==='HYBRID'?'HYBRID':'EVENT'}</span>
  <span className="relative mt-3 line-clamp-2 text-xl font-extrabold leading-tight tracking-tight">{event.title}</span>
  <span className="relative mt-1 line-clamp-2 text-xs font-medium text-white/90">{dateShort(event.startsAt)} · {[event.city,event.country?countryLabel(event.country):null].filter(Boolean).join(', ')||'View location'}</span>
  <span className="relative mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold">{priceLabel(event)}</span><span className="inline-flex min-h-11 items-center rounded-full bg-white px-3.5 text-xs font-bold text-slate-900">View event ›</span></span>
 </button>
}
