'use client'

import { useState } from 'react'
import { CalendarDays, MapPin, Monitor, Users, Radio, Ticket, Star, ListChecks, Check } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { navigate } from '../router'
import { money, dateShort, humanize } from '../format'
import { countryLabel } from '../lib/global-locations'

export interface EventCardData {
  id: string
  slug: string
  title: string
  summary?: string | null
  coverImageUrl?: string | null
  startsAt: string
  endsAt?: string
  city?: string | null
  country?: string
  mode?: string
  status?: string
  categorySlug?: string
  isFeatured?: boolean
  boostedUntil?: string | null
  sponsored?: boolean
  ratingAvg?: number
  ratingCount?: number
  org?: { name: string; slug?: string; verifiedAt?: string | null } | null
  ticketTypes?: { priceMinor: number; currency?: string; quota?: number; soldCount?: number }[]
}

/** Real capacity signal from active ticket types (quota 0 = unlimited). */
export function inventoryState(event: EventCardData): 'SOLD_OUT' | 'SELLING_FAST' | null {
  if (event.status && !['PUBLISHED', 'LIVE'].includes(event.status)) return null
  let quota = 0
  let sold = 0
  for (const t of event.ticketTypes ?? []) {
    if (t.quota && t.quota > 0) {
      quota += t.quota
      sold += Math.min(t.soldCount ?? 0, t.quota)
    }
  }
  if (quota === 0) return null
  if (sold >= quota) return 'SOLD_OUT'
  if (sold / quota >= 0.7) return 'SELLING_FAST'
  return null
}

export function priceLabel(event: EventCardData): string {
  const prices = (event.ticketTypes ?? []).map((t) => t.priceMinor)
  if (prices.length === 0) return '—'
  const currencies = new Set((event.ticketTypes ?? []).map((t) => t.currency ?? 'GHS'))
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  if (max === 0) return 'Free'
  if (currencies.size > 1) return 'View ticket prices'
  const currency = [...currencies][0] ?? 'GHS'
  if (min === 0) return 'Free & paid'
  if (min === max) return money(min, currency)
  return `From ${money(min, currency)}`
}

export function EventCard({ event, index = 0, footer, compare, responsiveLandscape=false, teaser=false }: {
  event: EventCardData
  index?: number
  footer?: React.ReactNode
  responsiveLandscape?:boolean
  teaser?:boolean
  compare?: { selected: boolean; onToggle: () => void }
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const isLive = event.status === 'LIVE'
  const inventory = inventoryState(event)
  return (
    <Card
      role="link"
      tabIndex={0}
      aria-label={`View event: ${event.title}`}
      className={"ievx-card-hover ievx-event-card group flex-col gap-0 overflow-hidden rounded-2xl border-border/70 bg-card py-0 cursor-pointer"+(responsiveLandscape?" ievx-event-landscape":"")+(teaser?" ievx-event-teaser":"")}
      style={{ animationDelay: `${Math.min(index * 40, 320)}ms` }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          navigate(`/event/${event.slug}`)
        }
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement
        if (target.closest('button,a,input,select,textarea,[role="button"]')) return
        navigate(`/event/${event.slug}`)
      }}
    >
      {/* R19: landscape 16/10 banner (was portrait 3/4 — tall banners swallowed
          rails and the promoted rail; landscape is the standard event-ticketing
          banner and keeps cards compact at every width). */}
      <div className="ievx-event-art relative aspect-[16/10] overflow-hidden bg-muted">
        {event.coverImageUrl && !imgFailed ? (
          <img
            src={event.coverImageUrl}
            alt={`${event.title} artwork`}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-accent/20 to-primary/5 p-6 text-center">
            <span className="text-lg font-semibold text-foreground/70">{event.title}</span>
          </div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {isLive && (
            <span className="relative inline-flex">
              <span className="efx-badge-ping__ping" aria-hidden style={{ width: 8, height: 8, top: 3, right: 3 }} />
              <span className="relative inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow">
                <span className="ievx-live-dot" style={{ background: 'white' }} /> Live
              </span>
            </span>
          )}
          {event.sponsored && (
            <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground shadow">Sponsored</span>
          )}
          {event.isFeatured && !event.sponsored && (
            <span className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow">Featured</span>
          )}
          {inventory === 'SELLING_FAST' && (
            <span className="rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow">Selling fast</span>
          )}
          {inventory === 'SOLD_OUT' && (
            <span className="rounded-full bg-foreground/80 px-2.5 py-1 text-[11px] font-semibold text-background shadow">Sold out</span>
          )}
        </div>
        {compare && <button type="button"
          className={(responsiveLandscape?'max-sm:hidden ':'')+'absolute right-3 top-3 z-10 inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold shadow-md backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' + (compare.selected ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-white/40 bg-black/70 text-white hover:bg-black/90')}
          aria-label={(compare.selected ? 'Remove ' : 'Add ') + event.title + (compare.selected ? ' from comparison' : ' to comparison')}
          aria-pressed={compare.selected}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); compare.onToggle() }}>
          {compare.selected ? <Check className="size-4" aria-hidden /> : <ListChecks className="size-4" aria-hidden />}
          {compare.selected ? 'Selected' : 'Compare'}
        </button>}
      </div>
      <div className="ievx-event-copy flex min-w-0 flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-primary">
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4 shrink-0" aria-hidden />{dateShort(event.startsAt)}</span>
          {event.mode === 'VIRTUAL' ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Monitor className="size-4 shrink-0" aria-hidden />Online</span>
          ) : (event.city || event.country) && (
            <span className="inline-flex min-w-0 items-start gap-1.5 text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /><span className="break-words">{[event.city, event.country ? countryLabel(event.country) : null].filter(Boolean).join(', ')}</span></span>
          )}
        </div>
        <h3 className="break-words text-lg font-bold leading-snug group-hover:text-primary">{event.title}</h3>
        {event.org?.name && <p className="break-words text-sm leading-relaxed text-muted-foreground">{event.org.name}{event.org.verifiedAt ? ' · Verified' : ''}</p>}
        {!teaser && typeof event.ratingAvg === 'number' && event.ratingCount && event.ratingCount > 0 && (
          <p className="flex items-center gap-1 text-sm font-medium" aria-label={`Rated ${event.ratingAvg} out of 5 by ${event.ratingCount} attendees`}>
            <Star className="h-3.5 w-3.5 fill-accent text-accent" aria-hidden />
            <span className="font-bold">{event.ratingAvg}</span>
            <span className="text-muted-foreground">({event.ratingCount} review{event.ratingCount === 1 ? '' : 's'})</span>
          </p>
        )}
        <div className="ievx-event-footer mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          {teaser?<span className="text-xs font-bold text-primary">Details ›</span>:<Badge variant="outline" className="gap-1 text-sm capitalize">
            {event.mode === 'VIRTUAL' ? <Monitor className="h-3 w-3" /> : event.mode === 'HYBRID' ? <Radio className="h-3 w-3" /> : <MapPin className="h-3 w-3" />}
            {humanize(event.mode ?? 'Physical')}
          </Badge>}
          <span className="text-base font-bold text-primary">{priceLabel(event)}</span>
        </div>
        {responsiveLandscape&&compare&&<button type="button" className="flex min-h-9 w-fit items-center gap-1.5 rounded-md px-1 text-xs font-semibold text-primary sm:hidden" aria-label={(compare.selected?'Remove ':'Add ')+event.title+(compare.selected?' from comparison':' to comparison')} aria-pressed={compare.selected} onClick={e=>{e.preventDefault();e.stopPropagation();compare.onToggle()}}>{compare.selected?<Check className="size-4" aria-hidden/>:<ListChecks className="size-4" aria-hidden/>}{compare.selected?'Selected':'Compare'}</button>}
        {footer}
      </div>
    </Card>
  )
}

export function EventCardSkeleton() {
  return (
    <Card className="flex-col gap-0 overflow-hidden rounded-2xl py-0" aria-hidden>
      <div className="ievx-skeleton aspect-[16/10] w-full" />
      <div className="space-y-3 p-5">
        <div className="ievx-skeleton h-4 w-4/5 rounded" />
        <div className="ievx-skeleton h-3 w-2/5 rounded" />
        <div className="ievx-skeleton h-6 w-24 rounded-full" />
      </div>
    </Card>
  )
}

export function EventRow({ event }: { event: EventCardData }) {
  return (
    <button
      className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card p-3 text-left ievx-card-hover"
      onClick={() => navigate(`/event/${event.slug}`)}
    >
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
        {event.coverImageUrl ? (
          <img src={event.coverImageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center"><Ticket className="h-5 w-5 text-muted-foreground" /></div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-base font-semibold">{event.title}</p>
        <p className="break-words text-sm text-muted-foreground">{event.org?.name} · {dateShort(event.startsAt)}</p>
      </div>
      <span className="text-sm font-bold text-primary">{priceLabel(event)}</span>
    </button>
  )
}

export function StatsChip({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-secondary/70 px-3 py-2">
      {icon}
      <div>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-sm font-bold">{value}</p>
      </div>
    </div>
  )
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-secondary/30 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
        <Users className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
      <p className="font-semibold">{title}</p>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  )
}
