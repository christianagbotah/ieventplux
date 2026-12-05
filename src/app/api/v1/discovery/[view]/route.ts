import { NextRequest } from 'next/server'
import { handle, jsonOk, jsonList, pagination, errors } from '@/server/api'
import { db } from '@/lib/db'
import { PUBLIC_EVENT_WHERE, sponsoredEvents, buildDiscoveryWhere } from '@/server/services/events'
import {publicReelWhere,lovedReels} from '@/server/reel-reaction-policy'
import {publicNextEvent} from '@/server/reel-next-event-policy'
import { parseCompareIds } from '@/server/public-event-compare'

/**
 * GET /api/v1/discovery/[view] — home | categories | live | reels | search
 * Unlisted and invitation-only events are excluded from every discovery path.
 */

export async function GET(req: NextRequest, ctx: { params: Promise<{ view: string }> }) {
  return handle(async () => {
    const { view } = await ctx.params
    const url = new URL(req.url)
    const now = new Date()

    if (view === 'compare') {
      let ids: string[]
      try {
        ids = parseCompareIds(url.searchParams.get('ids'))
      } catch {
        throw errors.badRequest('Choose up to three different events to compare.')
      }
      // All visibility, soft-deletion and publication gates are enforced BEFORE
      // querying. Inaccessible/unlisted event IDs never leak event data.
      const events = await db.event.findMany({
        where: { ...PUBLIC_EVENT_WHERE, id: { in: ids } },
        select: {
          id: true, slug: true, title: true, summary: true,
          coverImageUrl: true, startsAt: true, endsAt: true, timezone: true,
          city: true, country: true, mode: true, status: true, categorySlug: true,
          org: { select: { name: true, slug: true, verifiedAt: true } },
          ticketTypes: { where: { active: true }, select: {
            priceMinor: true, currency: true, quota: true, soldCount: true,
          } },
          reviews: { where: { status: 'VISIBLE' }, select: { rating: true } },
        },
      })
      const byId = new Map(events.map((event) => [event.id, event]))
      return jsonOk({
        items: ids.flatMap((id) => {
          const event = byId.get(id)
          return event ? [withRating(event)] : []
        }),
      })
    }

    if (view === 'locations') {
      // Only countries with visible, current events appear. Do not claim
      // worldwide event inventory or infer a visitor's location from IP.
      const [countries, categories] = await Promise.all([db.event.groupBy({
        by: ['country'],
        where: { ...PUBLIC_EVENT_WHERE, status: { in: ['PUBLISHED', 'LIVE', 'POSTPONED'] }, endsAt: { gte: now } },
        _count: true,
      }), db.category.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } })])
      return jsonOk({
        categories,
        countries: countries
          .filter((row) => /^[A-Z]{2}$/.test(row.country))
          .map((row) => ({ code: row.country, count: row._count }))
          .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)),
      })
    }

    if (view === 'home') {
      const [featured, upcoming, liveNow, categories, sponsored, stats, cityRows] = await Promise.all([
        db.event.findMany({ where: { ...PUBLIC_EVENT_WHERE, isFeatured: true, startsAt: { gte: now } }, orderBy: { startsAt: 'asc' }, take: 6,
          select: { id: true, slug: true, title: true, summary: true, coverImageUrl: true, startsAt: true, timezone: true, city: true, country: true, mode: true, categorySlug: true, status: true, ticketTypes: { select: { priceMinor: true, currency: true, quota: true, soldCount: true }, where: { active: true } }, reviews: { select: { rating: true }, where: { status: 'VISIBLE' } }, org: { select: { name: true, slug: true } } } }),
        db.event.findMany({ where: { ...PUBLIC_EVENT_WHERE, startsAt: { gte: now } }, orderBy: { startsAt: 'asc' }, take: 12,
          select: { id: true, slug: true, title: true, summary: true, coverImageUrl: true, startsAt: true, timezone: true, city: true, country: true, mode: true, categorySlug: true, status: true, ticketTypes: { select: { priceMinor: true, currency: true, quota: true, soldCount: true }, where: { active: true } }, reviews: { select: { rating: true }, where: { status: 'VISIBLE' } }, org: { select: { name: true, slug: true } } } }),
        db.event.findMany({ where: { ...PUBLIC_EVENT_WHERE, status: 'LIVE' }, take: 6,
          select: { id: true, slug: true, title: true, coverImageUrl: true, startsAt: true, timezone: true, city: true, country: true, mode: true, status: true, categorySlug: true, ticketTypes: { select: { priceMinor: true, currency: true, quota: true, soldCount: true }, where: { active: true } }, org: { select: { name: true } }, broadcasts: { select: { id: true, status: true, accessPolicy: true } } } }),
        db.category.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
        sponsoredEvents(3),
        Promise.all([
          db.event.count({ where: { ...PUBLIC_EVENT_WHERE, startsAt: { gte: now } } }),
          db.organization.count({ where: { status: 'ACTIVE', deletedAt: null } }),
          db.event.count({ where: { ...PUBLIC_EVENT_WHERE, status: 'LIVE' } }),
        ]),
        db.event.findMany({ where: { ...PUBLIC_EVENT_WHERE, startsAt: { gte: now }, city: { not: null } }, distinct: ['city'], select: { city: true }, take: 20 }),
      ])
      return jsonOk({
        featured: featured.map((e) => withRating(e)),
        upcoming: upcoming.map((e) => withRating(e)),
        liveNow,
        categories,
        cities: cityRows.map((c) => c.city).filter((c): c is string => Boolean(c)),
        sponsored: sponsored.map((s) => ({
          campaignId: s.campaignId,
          event: { id: s.event.id, slug: s.event.slug, title: s.event.title, summary: s.event.summary, coverImageUrl: s.event.coverImageUrl, startsAt: s.event.startsAt, timezone: s.event.timezone, city: s.event.city, country: s.event.country, mode: s.event.mode, status: s.event.status, org: { name: s.event.org.name } },
          sponsored: true,
        })),
        stats: { upcomingEvents: stats[0], organizers: stats[1], liveNow: stats[2] },
      })
    }

    if (view === 'live') {
      // Public directory is a catalogue, never a playback or ingest response.
      const select = {
        id: true, title: true, accessPolicy: true, priceMinor: true,
        replayPriceMinor: true, currency: true, status: true,
        recordingStatus: true, startedAt: true, endedAt: true,
        minutesUsed: true, viewerCapacity: true,
        event: { select: { id: true, slug: true, title: true, coverImageUrl: true,
          org: { select: { name: true, slug: true } }, startsAt: true } },
      } as const
      const visibleEvent = { visibility: 'PUBLIC', deletedAt: null,
        org: { status: 'ACTIVE', deletedAt: null } }
      const [live, replays] = await Promise.all([
        db.liveBroadcast.findMany({
          where: { status: 'LIVE', event: { ...visibleEvent, status: { in: ['PUBLISHED', 'LIVE'] } } },
          select, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], take: 20,
        }),
        db.liveBroadcast.findMany({
          where: { status: 'ENDED', recordingStatus: 'AVAILABLE', event: { ...visibleEvent, status: { in: ['PUBLISHED', 'LIVE', 'ENDED'] } } },
          select, orderBy: [{ endedAt: 'desc' }, { id: 'asc' }], take: 12,
        }),
      ])
      return jsonOk({ live, replays }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (view === 'reels') {
      const owner=url.searchParams.get('expectedUserId')
      const viewer=owner===null?null:await (await import('@/server/api')).requireUser()
      if(viewer&&viewer.id!==owner)throw errors.conflict('Your account changed. Refresh Reels.')
      const clips = await db.mediaAsset.findMany({
        where: publicReelWhere,
        include: {
          event: { select: { id: true, slug: true, title: true, startsAt: true, org: { select: { name: true, slug: true } }, ticketTypes: { select: { priceMinor: true }, where: { active: true } } } },
          linksTo: { select: { id:true,slug:true,title:true,orgId:true,visibility:true,status:true,deletedAt:true,startsAt:true,org:{select:{status:true,deletedAt:true}} } },
          org: { select: { name: true, slug: true } },
        },
        orderBy: [{createdAt:'desc'},{id:'desc'}],
        take: 30,
      })
      const loved=lovedReels(viewer?await db.reaction.findMany({where:{targetType:'MEDIA',targetId:{in:clips.map(c=>c.id)},userId:viewer.id,kind:'HEART'},select:{targetId:true,kind:true}}):[])
      return jsonOk({
        clips: clips.map((c) => ({
          id: c.id, url: c.url, posterUrl: c.posterUrl ?? c.url, caption: c.caption, durationSec: c.durationSec,
          event: c.event, nextEvent: publicNextEvent(c.linksTo,c.orgId,c.eventId??'',now),
          org: c.org, views: c.views,myReaction:loved.has(c.id),
        })),
      },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (view === 'categories') {
      const categories = await db.category.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } })
      const counts = await db.event.groupBy({ by: ['categorySlug'], where: PUBLIC_EVENT_WHERE, _count: true })
      return jsonOk({ categories: categories.map((c) => ({ ...c, eventCount: counts.find((x) => x.categorySlug === c.slug)?._count ?? 0 })) })
    }

    if (view === 'search') {
      const { page, pageSize, offset } = pagination(req, 12, 36)
      const where = buildDiscoveryWhere({
        timezone: url.searchParams.get('timezone') ?? undefined,
        onlineOnly: url.searchParams.get('access') === 'ONLINE',
        q: url.searchParams.get('q') ?? undefined,
        country: url.searchParams.get('country')?.toUpperCase() || undefined,
        city: url.searchParams.get('city') ?? undefined,
        category: url.searchParams.get('category') ?? undefined,
        mode: (url.searchParams.get('mode') as 'PHYSICAL' | 'VIRTUAL' | 'HYBRID' | null) ?? undefined,
        price: (url.searchParams.get('price') as 'FREE' | 'PAID' | null) ?? undefined,
        when: (url.searchParams.get('when') as 'TODAY' | 'THIS_WEEK' | 'THIS_WEEKEND' | 'LIVE_NOW' | null) ?? undefined,
        from: url.searchParams.get('from') ?? undefined,
        to: url.searchParams.get('to') ?? undefined,
      })
      if (url.searchParams.get('when') === 'LIVE_NOW') where.status = 'LIVE'
      const items = await db.event.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: offset,
        take: pageSize,
        select: {
          id: true, slug: true, title: true, summary: true, coverImageUrl: true, startsAt: true, endsAt: true, timezone: true, city: true, country: true, mode: true, status: true, categorySlug: true,
          org: { select: { name: true, slug: true, verifiedAt: true } },
          ticketTypes: { select: { priceMinor: true, currency: true, quota: true, soldCount: true }, where: { active: true } },
          reviews: { select: { rating: true }, where: { status: 'VISIBLE' } },
        },
      })
      const total = await db.event.count({ where })
      return jsonList(items.map((e) => withRating(e)), total, page, pageSize)
    }

    throw errors.notFound('Unknown discovery view.')
  })
}

/** Attach an honest rating aggregate (VISIBLE reviews only) to a listing row. */
function withRating<T extends { reviews: { rating: number }[] }>(event: T): Omit<T, 'reviews'> & { ratingAvg: number; ratingCount: number } {
  const count = event.reviews.length
  const avg = count > 0 ? Math.round((event.reviews.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10 : 0
  const { reviews: _reviews, ...rest } = event
  return { ...rest, ratingAvg: avg, ratingCount: count }
}
