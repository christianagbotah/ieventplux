'use client'

/**
 * Offline ticket wallet — localStorage cache of the signed-in user's tickets
 * and the QR details they have opened. This is what makes a ticket scannable
 * when venue connectivity dies: the QR SVG and opaque payload are persisted
 * client-side the moment they are fetched, and every read is wrapped so
 * private-mode/quota failures degrade to "no cache" instead of crashing.
 *
 * Honesty contract: only what was actually opened (plus the last list) is
 * cached — never invent tickets, and every cached view is labelled with the
 * time it was saved.
 */

const LEGACY_LIST_KEY = 'ievp.tickets.v1'
const LEGACY_DETAIL_PREFIX = 'ievp.ticket.'
const WALLET_PREFIX = 'ievp.wallet.v2.'
const accountPrefix=(owner:string)=>WALLET_PREFIX+encodeURIComponent(owner)+'.'
const listKey=(owner:string)=>accountPrefix(owner)+'list'
const detailPrefix=(owner:string)=>accountPrefix(owner)+'detail.'
const MAX_DETAILS = 30

export interface CachedTicketRow {
  id: string
  code: string
  status: string
  checkedInAt?: string | null
  ticketType: { name: string; kind: string; includesVirtualAccess: boolean }
  event: {
    id: string
    title: string
    slug: string
    startsAt: string
    endsAt: string
    timezone: string
    venue?: { name: string; city?: string | null } | null
    org: { name: string }
  }
}

export interface CachedTicketDetail {
  row: CachedTicketRow
  qrSvg: string
  qrPayload: string
  savedAt: string
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Quota or private mode — the wallet is a resilience extra, never critical.
  }
}

export function cacheTicketList(owner:string,rows: CachedTicketRow[]): void {
  if(!owner)return
  writeJson(listKey(owner), { savedAt: new Date().toISOString(), rows })
}

export function readCachedTicketList(owner:string): { savedAt: string; rows: CachedTicketRow[] } | null {
  if(!owner)return null
  const cached=readJson<{ savedAt: string; rows: CachedTicketRow[] }>(listKey(owner))
  return cached&&Array.isArray(cached.rows)&&Number.isFinite(Date.parse(cached.savedAt))?cached:null
}

export function cacheTicketDetail(owner:string,detail: Omit<CachedTicketDetail, 'savedAt'>): void {
  if(!owner)return
  const prefix=detailPrefix(owner)
  const entry: CachedTicketDetail = { ...detail, savedAt: new Date().toISOString() }
  writeJson(`${prefix}${encodeURIComponent(detail.row.id)}`, entry)
  // Trim oldest beyond the cap so the wallet can never blow the quota.
  try {
    const keys: { key: string; savedAt: string }[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k && k.startsWith(prefix)) {
        const v = readJson<CachedTicketDetail>(k)
        if (v) keys.push({ key: k, savedAt: v.savedAt })
      }
    }
    if (keys.length > MAX_DETAILS) {
      keys.sort((a, b) => a.savedAt.localeCompare(b.savedAt))
      for (const stale of keys.slice(0, keys.length - MAX_DETAILS)) window.localStorage.removeItem(stale.key)
    }
  } catch {
    // ignore
  }
}

export function readCachedTicketDetail(owner:string,id: string): CachedTicketDetail | null {
  if(!owner)return null
  const cached=readJson<CachedTicketDetail>(detailPrefix(owner)+encodeURIComponent(id))
  return cached?.row?.id===id&&Number.isFinite(Date.parse(cached.savedAt))?cached:null
}

export function clearTicketCache(): void {
  try {
    const stale: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k && (k === LEGACY_LIST_KEY || k.startsWith(LEGACY_DETAIL_PREFIX) || k.startsWith(WALLET_PREFIX))) stale.push(k)
    }
    for (const k of stale) window.localStorage.removeItem(k)
  } catch {
    // ignore
  }
}
