import {catalogueConciergeReply,conciergeLocalIntent} from '@/server/ai/concierge-fallback'
import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors, rateLimit, sanitizeText } from '@/server/api'
import { db } from '@/lib/db'
import { env } from '@/server/env'
import { formatMoney } from '@/server/money'
import { PUBLIC_EVENT_WHERE, buildDiscoveryWhere } from '@/server/services/events'
import { llmClient, llmReply, llmJson } from '@/server/ai/llm'
import { membershipFor, orgCan } from '@/server/permissions'
import {rankRecommendations,type RecommendationSignals} from '@/server/ai/recommendation-policy'
import {validVoiceFile,validVoiceContainer,validVoiceContentLength} from '@/portal/lib/concierge-voice-policy'
import {plannerTicketEstimate,plannerCost,ghanaPlannerWindow} from '@/server/ai/planner-pricing'
import {validatedCatalogueFilters,catalogueResultSummary} from '@/server/ai/catalogue-grounding'
import { interpretCatalogueQuery, actionableCatalogueWhere } from '@/server/catalogue-search'

/**
 * AI surface (brief §7 — AI assistance is additive, never core-path):
 *  POST /api/v1/ai/chat        { message, conversationId? }        → concierge reply with REAL event context
 *  POST /api/v1/ai/voice       (multipart: audio)                  → ASR → LLM (DB context) → TTS turn
 *  POST /api/v1/ai/search      { query }                           → natural language → validated filters → REAL DB results
 *  POST /api/v1/ai/planner     { window, city?, budgetMinor?, partySize?, interests?[] } → day-by-day itinerary from REAL events + honest budget math
 *  POST /api/v1/ai/recommend   {}                                  → history-based picks (LLM) with honest trending fallback
 *  POST /api/v1/ai/studio      { kind, ... }                       → organizer copywriting + poster image generation
 * The z-ai-web-dev-sdk runs server-side only. No fabricated catalogue data: every filter is
 * validated against live categories, and results always come from the database.
 */

type RouteContext = { params: Promise<{ mode: string }> }

// LLM plumbing (client, reply, JSON extraction) lives in '@/server/ai/llm' —
// shared with the round-14 organizer advisor so the pipeline stays identical.

async function ttsBase64(text: string): Promise<string | null> {
  try {
    const zai = await llmClient()
    const clipped = text.slice(0, 1000) // SDK limit: 1024 chars; wav is the supported non-streaming format here
    const response = await zai.audio.tts.create({
      input: clipped,
      voice: 'tongtong',
      speed: 1.0,
      response_format: 'wav',
      stream: false,
    })
    const arrayBuffer = await response.arrayBuffer()
    const bytes=new Uint8Array(arrayBuffer)
    return validVoiceContainer('audio/wav',bytes)?Buffer.from(bytes).toString('base64'):null
  } catch {
    return null // voice reply degrades to text; never fake audio
  }
}

async function transcribe(buffer: ArrayBuffer): Promise<string> {
  const zai = await llmClient()
  const response = await zai.audio.asr.create({
    file_base64: Buffer.from(new Uint8Array(buffer)).toString('base64'),
  })
  return (response.text ?? '').trim()
}

// ── Concierge context ─────────────────────────────────────────────────────────

async function buildConciergeContext(): Promise<string> {
  const now = new Date()
  const [events, live, categories] = await Promise.all([
    db.event.findMany({
      where: { ...PUBLIC_EVENT_WHERE, status: { in: ['PUBLISHED', 'LIVE'] }, startsAt: { gte: now } },
      orderBy: { startsAt: 'asc' },
      take: 12,
      select: { title: true, startsAt: true, city: true, mode: true, categorySlug: true, org: { select: { name: true } }, ticketTypes: { select: { name: true, priceMinor: true,currency:true }, where: { active: true } } },
    }),
    db.liveBroadcast.findMany({ where: { status: 'LIVE', event: {...PUBLIC_EVENT_WHERE,status:{in:['PUBLISHED','LIVE']} } }, take: 4, select: { title: true, accessPolicy: true, event: { select: { title: true } } } }),
    db.category.findMany({ where: { active: true }, take: 10, select: { name: true } }),
  ])
  const lines = events.map((e) => {
    const prices = e.ticketTypes.map((t) => (t.priceMinor === 0 ? 'Free' : formatMoney(t.priceMinor,t.currency))).slice(0, 3).join(', ')
    return `- "${e.title}" by ${e.org.name} — ${e.categorySlug}, ${e.city ?? 'online'}, ${e.mode.toLowerCase()}, ${e.startsAt.toUTCString()}${prices ? `, tickets: ${prices}` : ''}`
  })
  const liveLines = live.map((b) => `- BROADCAST CATALOGUE (delivery not verified): "${b.title}" (${b.accessPolicy === 'FREE' ? 'free access' : b.accessPolicy === 'PAID' ? 'paid pass' : 'restricted access'}) for ${b.event.title}`)
  return [
    'You are the iEventPlux Concierge for events in Ghana (currency: Ghana cedis, ₵).',
    'Answer helpfully and concisely. Recommend only events listed below — never invent events, prices or availability.',
    'For anything outside this list (refunds, payouts, passwords), point the user to the relevant app section: My Tickets, Orders, or event support contact.',
    liveLines.length ? `Current broadcast listings (actual video delivery not verified):\n${liveLines.join('\n')}` : '',
    `Upcoming public events:\n${lines.join('\n')}`,
    `Categories: ${categories.map((c) => c.name).join(', ')}.`,
  ].filter(Boolean).join('\n\n')
}

async function ensureConversation(userId: string, mode: 'TEXT' | 'VOICE', conversationId?: string) {
  if (conversationId) {
    const existing = await db.aiConversation.findUnique({ where: { id: conversationId } })
    if (existing && existing.userId === userId) {
      await db.aiConversation.update({ where: { id: existing.id }, data: { lastActiveAt: new Date() } })
      return existing.id
    }
  }
  const created = await db.aiConversation.create({ data: { userId, mode } })
  return created.id
}

// ── AI smart search: natural language → validated filters → real DB results ──

interface ParsedFilters {
  summary?: string
  filters?: {
    category?: string | null
    city?: string | null
    mode?: string | null
    price?: string | null
    when?: string | null
    keywords?: string | null
  }
}

const eventCardSelect = {
  id: true, slug: true, title: true, summary: true, categorySlug: true, coverImageUrl: true,
  mode: true, status: true, startsAt: true, endsAt: true, city: true, country: true,
  isFeatured: true, boostedUntil: true,
  org: { select: { name: true, slug: true, verifiedAt: true } },
  ticketTypes: { select: { priceMinor: true, currency: true, quota: true, soldCount: true }, where: { active: true } },
} as const

/** Honest no-model fallback; real public inventory, never fabricated AI. */
async function runCatalogueSearch(query: string) {
  const now = new Date()
  const [categories, cityRows] = await Promise.all([
    db.category.findMany({ where: { active: true }, select: { slug: true, name: true } }),
    db.event.findMany({
      where: { ...PUBLIC_EVENT_WHERE, city: { not: null }, endsAt: { gte: now } },
      distinct: ['city'], take: 100, select: { city: true },
    }),
  ])
  const filters = interpretCatalogueQuery(query, categories, cityRows.map((c) => c.city).filter((v): v is string => Boolean(v)))
  const where = buildDiscoveryWhere({
    q: filters.keywords ?? undefined,
    category: filters.category ?? undefined,
    city: filters.city ?? undefined,
    mode: filters.mode ?? undefined,
    price: filters.price ?? undefined,
    when: filters.when ?? undefined,
  }, now)
  const actionableWhere:Record<string,unknown>=actionableCatalogueWhere(where,now)
  const [items, total] = await Promise.all([
    db.event.findMany({ where:actionableWhere, orderBy: { startsAt: 'asc' }, take: 12, select: eventCardSelect }),
    db.event.count({ where:actionableWhere }),
  ])
  return {
    summary:catalogueResultSummary(total,'CATALOGUE'),
    filters, items, total, source: 'CATALOGUE' as const,
  }
}

async function runSmartSearch(query: string) {
  const now = new Date()
  const [categories, cityRows] = await Promise.all([
    db.category.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' }, select: { slug: true, name: true } }),
    db.event.findMany({ where: { ...PUBLIC_EVENT_WHERE, city: { not: null } }, distinct: ['city'], select: { city: true }, take: 25 }),
  ])
  const categoryList = categories.map((c) => `${c.slug} (${c.name})`).join(', ')
  const cityList = cityRows.map((c) => c.city).filter(Boolean).join(', ')

  const system = [
    'You translate natural-language event searches into JSON filters for iEventPlux, an events platform in Ghana (currency ₵).',
    `Today is ${now.toUTCString()}.`,
    `Valid category slugs: ${categoryList || '(none)'}.`,
    `Known cities: ${cityList || 'Accra'}.`,
    'Respond with ONLY a JSON object, no prose:',
    '{"summary": string, "filters": {"category": string|null, "city": string|null, "mode": "PHYSICAL"|"VIRTUAL"|"HYBRID"|null, "price": "FREE"|"PAID"|null, "when": "TODAY"|"THIS_WEEK"|"THIS_WEEKEND"|null, "keywords": string|null}}',
    'Rules: category must be a slug from the list or null. city must come from the known cities (or null). when maps relative dates (today/this weekend/this week). keywords = 1-3 remaining search words not covered by other filters (or null).',
    'summary = one friendly sentence (max 120 chars) telling the user what you are looking for. Never invent events or prices.',
  ].join('\n')

  const parsed = await llmJson<ParsedFilters>(system, query)
  const filters=validatedCatalogueFilters(parsed?.filters,categories,cityRows.map(c=>c.city))
  if(!filters)throw errors.unavailable('AI_BAD_RESPONSE','Search filters could not be validated against the public catalogue.')
  const {category,city,mode,price,when,keywords}=filters

  const where = buildDiscoveryWhere({ q: keywords, category, city, mode, price, when }, now)
  const actionableWhere:Record<string,unknown>=actionableCatalogueWhere(where,now)
  const [items, total] = await Promise.all([
    db.event.findMany({ where:actionableWhere, orderBy: { startsAt: 'asc' }, take: 12, select: eventCardSelect }),
    db.event.count({ where:actionableWhere }),
  ])

  return {
    summary:catalogueResultSummary(total,'AI'),
    filters: {
      category: category ?? null,
      city: city ?? null,
      mode: mode ?? null,
      price: price ?? null,
      when: when ?? null,
      keywords: keywords ?? null,
    },
    items,
    total,
  }
}

// ── AI recommendations: real history → LLM picks → honest fallback ───────────

async function runRecommendations(userId:string,personalize:boolean){
 const now=new Date()
 let signals:RecommendationSignals|undefined
 // Personal history is queried only after an explicit request. No history is
 // sent to a model provider. Only public, active event metadata participates.
 if(personalize){
  const [tickets,saves,follows]=await Promise.all([
   db.ticket.findMany({where:{userId,status:{in:['VALID','CHECKED_IN']},event:PUBLIC_EVENT_WHERE},select:{eventId:true,event:{select:{categorySlug:true,city:true,orgId:true}}},orderBy:[{issuedAt:'desc'},{id:'desc'}],take:60}),
   db.eventInterest.findMany({where:{userId,event:PUBLIC_EVENT_WHERE},select:{eventId:true,event:{select:{categorySlug:true,city:true,orgId:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],take:60}),
   db.follow.findMany({where:{followerId:userId,orgId:{not:null},org:{status:'ACTIVE',deletedAt:null}},select:{orgId:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:60})
  ])
  const history=[...tickets,...saves]
  signals={categories:[...new Set(history.map(r=>r.event.categorySlug))],cities:[...new Set(history.map(r=>r.event.city).filter((v):v is string=>!!v))],organizers:[...new Set([...history.map(r=>r.event.orgId),...follows.map(r=>r.orgId).filter((v):v is string=>!!v)])],excluded:[...new Set(history.map(r=>r.eventId))]}
 }
 const candidates=await db.event.findMany({where:{...PUBLIC_EVENT_WHERE,status:{in:['PUBLISHED','LIVE']},startsAt:{gte:now},...(signals?.excluded.length?{id:{notIn:[...signals.excluded]}}:{})},orderBy:[{startsAt:'asc'},{id:'asc'}],take:60,select:{...eventCardSelect,orgId:true}})
 const result=rankRecommendations(candidates,signals)
 return {items:result.items.map(({orgId,...item})=>item),reasons:result.reasons,personalized:result.personalized,degraded:!result.personalized,source:'CATALOGUE',note:personalize&&!result.personalized?'No matching history signals in the current catalogue; showing general picks.':null}
}

// ── AI planner: day-by-day itinerary from REAL catalogue events ──────────────

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

async function runPlanner(body: Record<string, unknown>) {
  const now = new Date()
  const kind = ['THIS_WEEKEND', 'NEXT_WEEKEND', 'NEXT_7_DAYS'].includes(String(body.window)) ? String(body.window) : 'THIS_WEEKEND'
  const win = ghanaPlannerWindow(kind, now)
  const city = typeof body.city === 'string' && body.city.trim() ? sanitizeText(body.city, 60) : undefined
  const rawBudget = Number(body.budgetMinor)
  const budgetMinor = Number.isFinite(rawBudget) && rawBudget > 0 ? Math.min(Math.round(rawBudget), 100_000_00) : null
  const rawParty = Number(body.partySize)
  const partySize = Number.isFinite(rawParty) && rawParty >= 1 ? Math.min(Math.round(rawParty), 12) : 1
  const interests = Array.isArray(body.interests)
    ? body.interests.filter((i) => typeof i === 'string').map((i) => sanitizeText(i as string, 40)).filter(Boolean).slice(0, 4)
    : []

  const where: Record<string, unknown> = {
    ...PUBLIC_EVENT_WHERE,
    status: { in: ['PUBLISHED', 'LIVE'] },
    startsAt: { gte: new Date(Math.max(now.getTime(), win.start.getTime())), lt: win.end },
  }
  if (city) where.city = { contains: city,mode:'insensitive' }

  const candidates = await db.event.findMany({ where, orderBy: { startsAt: 'asc' }, take: 40, select:{...eventCardSelect,ticketTypes:{where:{active:true},select:{priceMinor:true,currency:true,quota:true,soldCount:true,reservedCount:true,perBuyerLimit:true,saleStartsAt:true,saleEndsAt:true}}} })
  if (candidates.length === 0) {
    return {
      summary: `No events are on the catalogue for ${win.label.toLowerCase()}${city ? ` in ${city}` : ''} yet.`,
      degraded: true, note:'Catalogue results; no itinerary generated.', budgetNote: null,
      window: { kind, label: win.label, start: win.start.toISOString(), end: win.end.toISOString() },
      partySize, budgetMinor, ...plannerCost([],partySize), days: [], empty: true,
    }
  }

  const info=candidates.map(e=>({e,...plannerTicketEstimate(e.ticketTypes,partySize,now)}))
  interface PlanPick {event:(typeof candidates)[number];reason:string;estMinor:number|null;availability:'ESTIMATED'|'UNCONFIRMED'}
  const byId = new Map(info.map((i) => [i.e.id, i]))
  const days = new Map<string, PlanPick[]>()
  const seen = new Set<string>()
  const addPick = (item:(typeof info)[number], reason: string) => {
    if (seen.has(item.e.id)) return
    seen.add(item.e.id)
    const key = dayKey(item.e.startsAt)
    const list = days.get(key) ?? []
    list.push({event:item.e,reason,estMinor:item.estMinor,availability:item.availability})
    days.set(key, list)
  }

  let summary = ''
  let degraded = false
  let note: string | null = null

  try {
    if(!env.aiEnabled)throw Error('Model disabled')
    const system = [
      'You are the iEventPlux planner for events in Ghana (currency: Ghana cedis, ₵). Build a day-by-day itinerary using ONLY the listed events.',
      `Today is ${now.toUTCString()}. The plan covers ${win.label} (${win.start.toUTCString()} to ${win.end.toUTCString()}).`,
      'Respond with ONLY JSON: {"summary": string, "days": [{"date": "YYYY-MM-DD", "picks": [{"id": string, "reason": string}]}]}',
      'Rules: 1-3 picks per day (a day may be skipped if nothing fits). Picks must be chronological within each day. reason = max 100 chars, warm and specific to that event.',
      'Prefer events matching the stated interests and city. Do not claim ticket availability, waitlists or confirmed pricing. Unknown price is not free.',
      budgetMinor
        ? `Total ticket cost (listed price x ${partySize} ${partySize === 1 ? 'person' : 'people'}) must stay within ${formatMoney(budgetMinor)} when possible.`
        : `Party size: ${partySize} ${partySize === 1 ? 'person' : 'people'}.`,
      interests.length ? `Stated interests: ${interests.join(', ')}.` : '',
      'summary = one friendly sentence (max 140 chars) framing the plan. Never invent events, prices or ids.',
    ].filter(Boolean).join('\n')

    const candidateLines = info.map((i) => {
      const priceLine = i.estMinor===null?'ticket price or party availability unconfirmed':i.estMinor===0?'listed free tier estimate':`estimated ${formatMoney(i.estMinor)} each`
      const availability = i.availability==='UNCONFIRMED'?'availability unconfirmed':'listed inventory estimate only'
      return `- id=${i.e.id} | "${i.e.title}" | cat=${i.e.categorySlug} | ${i.e.city ?? 'online'} | ${i.e.mode.toLowerCase()} | ${i.e.startsAt.toUTCString()} | ${priceLine} | ${availability}`
    })
    const parsed = await llmJson<{ summary?: string; days?: { date?: string; picks?: { id?: string; reason?: string }[] }[] }>(system, candidateLines.join('\n'))
    summary = ''
    for (const day of parsed.days ?? []) {
      for (const pick of (day.picks ?? []).slice(0, 4)) {
        const match = typeof pick.id === 'string' ? byId.get(pick.id) : undefined
        if (!match) continue
        addPick(match,'Selected from the public event catalogue.')
      }
    }
  } catch {
    degraded = true
    note = 'Catalogue plan without model generation. Ticket estimates are not reservations.'
  }

  // Honest fallback: popularity (real soldCount) ranking, never fake personalization.
  if (days.size === 0) {
    degraded = true
    note = note ?? 'Demand-ranked schedule from the live catalogue.'
    const ranked = [...info].sort((a, b) => Number(interests.includes(b.e.categorySlug))-Number(interests.includes(a.e.categorySlug))||Number(a.estMinor===null)-Number(b.estMinor===null)||b.soldTotal-a.soldTotal||a.e.startsAt.getTime()-b.e.startsAt.getTime())
    for (const item of ranked) {
      const key = dayKey(item.e.startsAt)
      const list = days.get(key) ?? []
      if (list.length >= 2) continue
      list.push({ event: item.e, reason:interests.includes(item.e.categorySlug)?'Matches your chosen interest.':'Public catalogue suggestion.',estMinor:item.estMinor,availability:item.availability })
      days.set(key, list)
    }
  }
  if (!summary) summary = `A ${win.label.toLowerCase()} plan from ${candidates.length} public event${candidates.length !== 1 ? 's' : ''}${city ? ` in ${city}` : ''}.`

  // Cap picks per day (LLM may over-fill) and order chronologically.
  const dayList = [...days.entries()]
    .map(([date, picks]) => ({ date, picks: picks.slice(0, 3).sort((a, b) => new Date(a.event.startsAt).getTime() - new Date(b.event.startsAt).getTime()) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))

  const allPicks = dayList.flatMap((d) => d.picks)
  const cost=plannerCost(allPicks,partySize)
  let budgetNote:string|null=cost.unknownCount?'Some ticket prices or party availability are unconfirmed. Total and budget comparison are incomplete.':null
  if(budgetMinor&&cost.estTotalMinor!==null&&cost.estTotalMinor>budgetMinor)budgetNote=`Estimated ${formatMoney(cost.estTotalMinor)} for ${partySize} — above your ${formatMoney(budgetMinor)} budget. Adjust your picks or party size.`

  return {
    summary, degraded, note, budgetNote,
    window: { kind, label: win.label, start: win.start.toISOString(), end: win.end.toISOString() },
    partySize,budgetMinor,...cost,
    days:dayList.map(day=>({...day,picks:day.picks.map(pick=>({...pick,event:{...pick.event,ticketTypes:pick.event.ticketTypes.map(({priceMinor,currency,quota,soldCount})=>({priceMinor,currency,quota,soldCount}))}}))})),empty:dayList.length===0,
  }
}

// ── AI studio: organizer copywriting + poster generation ─────────────────────

async function runStudio(body: Record<string, unknown>) {
  const kind = String(body.kind ?? '')
  const str = (key: string, max = 300) => sanitizeText(body[key], max)
  const title = str('title', 140)
  if (kind !== 'poster' && title.length < 2) throw errors.badRequest('Event title is required.')

  if (kind === 'description') {
    const system = [
      'You write event descriptions for iEventPlux, a Ghanaian events platform (currency ₵).',
      'Respond with ONLY JSON: {"summary": string, "description": string, "tags": string[]}.',
      'summary: max 180 chars, plain text, compelling. description: 3-5 short markdown paragraphs (no headings level 1; use **bold** sparingly), warm professional tone, end with a call to action. tags: 3-6 lowercase topic tags.',
      'Ground every detail ONLY in the provided brief — never invent dates, prices, performers or venues.',
    ].join('\n')
    const brief = [
      `Title: ${title}`,
      body.category ? `Category: ${str('category', 40)}` : '',
      body.city ? `City/venue: ${str('city', 120)}` : '',
      body.dateText ? `Date/time: ${str('dateText', 80)}` : '',
      body.audience ? `Audience: ${str('audience', 200)}` : '',
      body.tone ? `Tone: ${str('tone', 40)}` : '',
      body.notes ? `Organizer notes: ${str('notes', 1200)}` : '',
    ].filter(Boolean).join('\n')
    const out = await llmJson<{ summary?: string; description?: string; tags?: unknown }>(system, brief)
    const tags = Array.isArray(out.tags) ? out.tags.filter((t) => typeof t === 'string').slice(0, 8) : []
    return {
      summary: String(out.summary ?? '').slice(0, 200),
      description: String(out.description ?? '').slice(0, 4000),
      tags,
    }
  }

  if (kind === 'captions') {
    const system = [
      'You write social launch captions for events on iEventPlux (Ghana, currency ₵).',
      'Respond with ONLY JSON: {"whatsapp": string, "x": string, "instagram": string}.',
      'whatsapp: warm broadcast message with emojis, max 500 chars. x: punchy, max 250 chars, 1-2 hashtags. instagram: caption + 4-6 hashtags, max 900 chars.',
      'Use only provided facts. Always end with a call to action to get tickets on iEventPlux.',
    ].join('\n')
    const brief = [
      `Event: ${title}`,
      body.dateText ? `Date/time: ${str('dateText', 80)}` : '',
      body.city ? `Location: ${str('city', 120)}` : '',
      body.highlights ? `Highlights: ${str('highlights', 800)}` : '',
      body.link ? `Ticket link: ${str('link', 200)}` : '',
    ].filter(Boolean).join('\n')
    const out = await llmJson<{ whatsapp?: string; x?: string; instagram?: string }>(system, brief)
    return {
      whatsapp: String(out.whatsapp ?? '').slice(0, 800),
      x: String(out.x ?? '').slice(0, 280),
      instagram: String(out.instagram ?? '').slice(0, 1000),
    }
  }

  if (kind === 'poster') {
    const vibe = str('vibe', 120) || 'modern, vibrant, professional'
    const palette = str('palette', 120) || 'emerald green and warm gold accents on deep charcoal'
    const prompt = [
      'Professional event poster design, portrait orientation, eye-catching composition with clear visual hierarchy.',
      title ? `Event title text "${title}" as the dominant headline.` : '',
      str('dateText', 80) ? `Include the date text "${str('dateText', 80)}".` : '',
      str('city', 120) ? `Include location text "${str('city', 120)}".` : '',
      `Style: ${vibe}. Color palette: ${palette}.`,
      'High-quality graphic design, poster layout with decorative shapes and depth, no watermark, no stock-photo people faces in focus.',
    ].filter(Boolean).join(' ')
    const zai = await llmClient()
    const image = await zai.images.generations.create({ prompt: prompt.slice(0, 1900), size: '864x1152' })
    const base64 = image?.data?.[0]?.base64
    if (!base64) throw errors.unavailable('AI_IMAGE_UNAVAILABLE', 'Poster generation is unavailable right now. Please try again.')
    return { imageBase64: base64, mimeType: 'image/png' }
  }

  throw errors.badRequest('Unknown studio kind. Use description, captions or poster.')
}

// ── Router ────────────────────────────────────────────────────────────────────

/** Public capability status for a graceful, non-misleading interface. */
export async function GET(_req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { mode } = await ctx.params
    if (mode !== 'status') throw errors.notFound('Unknown AI resource.')
    let available = false
    if (env.aiEnabled) {
      try { await llmClient(); available = true } catch { /* client config not present */ }
    }
    return jsonOk({
      available,
      voiceAvailable: available,
      catalogueSearch: true,
      catalogueChat: true,
      note: available
        ? 'AI SDK configuration is readable. Successful provider generation has not been verified by this check.'
        : 'AI model and voice are unavailable. Signed-in catalogue chat and public search use real events without a model.',
    }, { headers: { 'Cache-Control': 'public, max-age=60' } })
  })
}


/** Model generation is additive. Support/greetings never invoke it. Build
 * model context only after authentication, input validation and rate limits. */
async function conciergeTurn(message:string,history:{role:string;text:string}[]){
 const intent=conciergeLocalIntent(message)
 if(intent!=='CATALOGUE')return {reply:catalogueConciergeReply([],message),source:'CATALOGUE' as const}
 if(env.aiEnabled){
  try{
   const system=await buildConciergeContext()
   // Keep known account support turns out of subsequent model context.
   const safeHistory=history.filter(h=>conciergeLocalIntent(h.text)==='CATALOGUE'&&(h.role==='USER'||h.role==='ASSISTANT')).reverse().map(h=>({role:h.role,content:h.text}))
   const reply=await llmReply(system,[...safeHistory,{role:'user',content:message}])
   if(reply.trim())return {reply,source:'AI' as const}
  }catch{/* Model unavailable: independently search the real public catalogue. */}
 }
 const result=await runCatalogueSearch(message)
 return {reply:catalogueConciergeReply(result.items.map(e=>({title:e.title,city:e.city,startsAt:e.startsAt})),message),source:'CATALOGUE' as const}
}

export async function POST(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { mode } = await ctx.params
    // Authentication must be enforced before exposing organizer AI feature state.
    if (mode === 'studio') await requireUser()
    if (mode === 'search') {
      await rateLimit(req, 'ai-search', 12, 60_000)
      const body = await readJson<{ query?: string }>(req)
      const query = sanitizeText(body.query, 300)
      if (query.length < 3) throw errors.badRequest('Describe what you are looking for (at least 3 characters).')
      if (!env.aiEnabled) {
        return jsonOk(await runCatalogueSearch(query), { headers: { 'Cache-Control': 'no-store' } })
      }
      try {
        return jsonOk({ ...(await runSmartSearch(query)), source: 'AI' as const }, { headers: { 'Cache-Control': 'no-store' } })
      } catch {
        return jsonOk(await runCatalogueSearch(query), { headers: { 'Cache-Control': 'no-store' } })
      }
    }
    if (mode === 'planner') {
      await rateLimit(req, 'ai-planner', 8, 60_000)
      const body = await readJson<Record<string, unknown>>(req)
      const result = await runPlanner(body)
      return jsonOk(result,{headers:{'Cache-Control':'no-store'}})
    }
    if(mode==='recommend'){
      await rateLimit(req,'ai-recommend',10,60000)
      const user=await requireUser()
      const body=await readJson<{expectedUserId?:string;personalize?:boolean}>(req)
      if(body?.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh recommendations.')
      if(body?.personalize!==undefined&&typeof body.personalize!=='boolean')throw errors.badRequest('Choose general or personalized suggestions.')
      if(body?.personalize===true&&body.expectedUserId!==user.id)throw errors.conflict('Confirm your account before using history.')
      return jsonOk(await runRecommendations(user.id,body?.personalize===true),{headers:{'Cache-Control':'private, no-store'}})
    }
    if (!env.aiEnabled&&mode!=='chat') throw errors.unavailable('AI_DISABLED', 'AI generation is disabled on this deployment. Contact the platform administrator for activation.')

    if (mode === 'studio') {
      const user = await requireUser()
      const body = await readJson<Record<string, unknown>>(req)
      const orgId = String(body.orgId ?? '').trim()
      if (!orgId || orgId.length > 100) throw errors.badRequest('Choose the organization for your AI content.')
      const membership = await membershipFor(user.id, orgId)
      if (!membership || membership.orgStatus!=='ACTIVE' || !orgCan(membership.role, 'event:create')) throw errors.forbidden('AI content creation requires an accepted organizer event-manager role.')
      const kind = String(body.kind ?? '')
      if (kind === 'poster') await rateLimit(req, `ai-studio-poster-${user.id}`, 3, 60 * 60_000)
      else await rateLimit(req, `ai-studio-text-${user.id}`, 15, 60_000)
      return jsonOk(await runStudio(body), { headers: { 'Cache-Control': 'private, no-store' } })
    }

    const user = await requireUser()

    if (mode === 'chat') {
      await rateLimit(req, 'ai-chat', 20, 60_000)
      const body = (await req.json().catch(() => ({}))) as { message?: string; conversationId?: string;expectedUserId?:string }
      if(body?.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Reopen the concierge.')
      const message = sanitizeText(body?.message, 1000)
      if (message.length < 2) throw errors.badRequest('Message is required.')
      const conversationId = await ensureConversation(user.id, 'TEXT', body.conversationId)
      const history = await db.aiMessage.findMany({ where: { conversationId }, orderBy: [{createdAt:'desc'},{id:'desc'}], take: 20 })
      await db.aiMessage.create({ data: { conversationId, role: 'USER', text: message } })
      const {reply,source}=await conciergeTurn(message,history)
      await db.aiMessage.create({ data: { conversationId, role: 'ASSISTANT', text: reply } })
      return jsonOk({ conversationId, reply,source },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (mode === 'voice') {
      await rateLimit(req, 'ai-voice', 12, 60_000)
      if(!validVoiceContentLength(req.headers.get('content-length')))throw errors.badRequest('Voice upload exceeds the supported request size.')
      const form = await req.formData().catch(() => null)
      if (!form) throw errors.badRequest('Multipart form with an audio field is required.')
      const expected=form.get('expectedUserId')
      if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Reopen the concierge.')
      const audio = form.get('audio')
      const conversationIdField = form.get('conversationId')
      if (!(audio instanceof File)) throw errors.badRequest('An audio file is required.')
      if(!validVoiceFile(audio.type,audio.size))throw errors.badRequest('Choose supported audio up to 8MB.')

      const buffer=await audio.arrayBuffer()
      if(!validVoiceContainer(audio.type,new Uint8Array(buffer)))throw errors.badRequest('Audio content does not match its declared format.')
      let transcript:string
      try{transcript=(await transcribe(buffer)).slice(0,2000)}catch{throw errors.unavailable('VOICE_UNAVAILABLE','Voice transcription is unavailable. Please type your message instead.')}
      if (!transcript) {
        return jsonOk({ transcript: '', reply: '', audioBase64: null, note: 'No speech detected. Try speaking a bit longer.', conversationId: null },{headers:{'Cache-Control':'private, no-store'}})
      }
      const conversationId = await ensureConversation(user.id, 'VOICE', conversationIdField ? String(conversationIdField) : undefined)
      const history = await db.aiMessage.findMany({ where: { conversationId }, orderBy: [{createdAt:'desc'},{id:'desc'}], take: 12 })
      await db.aiMessage.create({ data: { conversationId, role: 'USER', text: transcript } })
      const {reply,source}=await conciergeTurn(transcript,history)
      await db.aiMessage.create({ data: { conversationId, role: 'ASSISTANT', text: reply } })
      const audioBase64 = source==='AI'?await ttsBase64(reply):null
      return jsonOk({
        transcript,
        reply,
        source,
        audioBase64,
        audioMime: audioBase64 ? 'audio/wav' : null,
        conversationId,
        ttsNote: audioBase64 ? null : source==='CATALOGUE'?'Catalogue or support reply — showing text only.':'Voice synthesis unavailable for this reply — showing text only.',
      },{headers:{'Cache-Control':'private, no-store'}})
    }

    throw errors.notFound('Unknown AI mode.')
  })
}
