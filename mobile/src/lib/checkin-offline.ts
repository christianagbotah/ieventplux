/**
 * Offline check-in support — the durable queue, roster cache and sync report
 * behind CheckinScreen. AsyncStorage stores the index; OS-protected
 * SecureStore holds pending credentials and review records. A journal
 * preserves acknowledged versus unacknowledged records across app kills.
 *
 * Honesty contract (mirrors src/server/services/checkin.ts):
 *  - The SERVER is the source of truth for every admission. Offline roster
 *    verdicts are advisory only ("roster match", "not on roster") — the queued
 *    scan is still replayed through POST /checkin/sync with source
 *    OFFLINE_SYNC so real duplicate/conflict detection happens server-side.
 *  - The queue is capped (MAX_QUEUE). New scans are refused at the cap;
 *    existing pending scans are never silently discarded.
 *  - Sync results are retained (bounded) so CONFLICT/DUPLICATE/INVALID
 *    outcomes can be reviewed in the scanner UI after a flush — the old stub
 *    only counted them.
 */

import type { CheckinRosterResponse, CheckinSyncResponse, ScanResult } from '../api/client'
import { loadDefaultKVStore, type KVStore } from './kv-store'
import {loadProtectedCheckinStore} from './protected-checkin-store'

export interface QueuedScan {
  eventId: string
  payload: string
  clientScanId: string
  capturedOfflineAt: string
}

/** Minimal roster row (server returns id/code/holderName/status — nothing else). */
export interface RosterTicket {
  id: string
  code: string
  holderName: string
  status: string
}

export interface RosterCache {
  eventId: string
  eventTitle?: string | null
  rosterVersion: string
  savedAt: string
  count: number
  tickets: RosterTicket[]
}

export interface SyncReportEntry {
  clientScanId?:string
  eventId?:string
  payload: string
  result: ScanResult['result']
  detail: string
  holder?: string
  syncedAt: string
}

export interface SyncReport {
  syncedAt: string
  synced: number
  retained: number
  droppedAtCap: number
  /** Non-ADMITTED outcomes — the entries a door lead must review. */
  review: SyncReportEntry[]
}

const LEGACY_QUEUE_KEY='ieventplux.checkin.offlineQueue'
const prefix=(owner:string)=>'ieventplux.checkin.v2.'+encodeURIComponent(owner)+'.'
const queueKey=(owner:string)=>prefix(owner)+'queue'
const rosterKey=(owner:string,event:string)=>prefix(owner)+'roster.'+encodeURIComponent(event)
const reportKey=(owner:string)=>prefix(owner)+'report'
let currentOwner:string|null=null
export function setOfflineCheckinOwner(owner:string|null){currentOwner=owner}
function assertOwner(owner:string){if(!owner||owner!==currentOwner)throw new Error('Check-in account changed. Sign in again.')}
export async function legacyCheckinPendingExists():Promise<boolean>{
 try{const value=await (await getStore()).getItem(LEGACY_QUEUE_KEY);return Boolean(value&&value!=='[]')}catch{return false}
}
// All queue mutations are serialized, including sync acknowledgements. New
// scans cannot overwrite the queue snapshot during a network reconciliation.
let queueTail:Promise<unknown>=Promise.resolve()
function serializeQueue<T>(task:()=>Promise<T>):Promise<T>{
 const result=queueTail.then(task,task)
 queueTail=result.then(()=>undefined,()=>undefined)
 return result
}
export async function clearCheckinCache(owner:string){
 const store=await getStore(),keys=await store.getAllKeys()
 await store.multiRemove(keys.filter(k=>k===reportKey(owner)||k.startsWith(prefix(owner)+'roster.')))
}
const MAX_ROSTER_AGE=24*60*60*1000
const MAX_QUEUE = 500
const MAX_REPORT = 500

// ────────────────────────────── injectable store / transport (test seam) ───

/**
 * Storage + transport injection seam. The app NEVER calls the setters: every
 * function defaults to protected native storage and the real api client, both resolved
 * lazily via dynamic import so that importing this module never evaluates
 * react-native (which would make the pure logic impossible to load under
 * `bun test`). checkin-offline.test.ts injects an in-memory KVStore and a
 * scripted fake transport here. Runtime behavior without injection is
 * identical to the pre-seam code.
 */
let storeOverride: KVStore | null = null

/** Swap the backing store. Pass null to restore the React Native default. */
export function setOfflineStore(store: KVStore | null): void {
  storeOverride = store
}

async function getStore(): Promise<KVStore> {
  return storeOverride ?? loadProtectedCheckinStore(await loadDefaultKVStore())
}

/** Request body of POST /checkin/sync (the shape api.checkin.sync accepts). */
export interface CheckinSyncRequest {
  eventId: string
  deviceSessionId?: string
  expectedUserId?:string
  scans: { payload: string; clientScanId: string; capturedOfflineAt?: string }[]
}

/** Transport surface this module needs from the api client (a subset of api.checkin). */
export interface CheckinTransport {
  roster(eventId: string,expectedUserId?:string): Promise<CheckinRosterResponse>
  sync(payload: CheckinSyncRequest): Promise<CheckinSyncResponse>
}

let transportOverride: CheckinTransport | null = null

/** Swap the network transport. Pass null to restore the real api client. */
export function setOfflineTransport(transport: CheckinTransport | null): void {
  transportOverride = transport
}

async function getTransport(): Promise<CheckinTransport> {
  if (transportOverride) return transportOverride
  const { api } = await import('../api/client')
  return api.checkin
}

// ─────────────────────────────────────────────────────────────── queue ───

function validScan(scan:QueuedScan):boolean{
 return Boolean(scan&&typeof scan.eventId==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(scan.eventId)&&
 typeof scan.payload==='string'&&scan.payload.trim()&&scan.payload.length<=2048&&
 typeof scan.clientScanId==='string'&&/^[a-zA-Z0-9_:\-{}]{1,128}$/.test(scan.clientScanId)&&
 typeof scan.capturedOfflineAt==='string'&&Number.isFinite(Date.parse(scan.capturedOfflineAt)))
}
export async function readQueue(owner:string):Promise<QueuedScan[]>{
 assertOwner(owner)
 const store=await getStore(),raw=await store.getItem(queueKey(owner))
 assertOwner(owner)
 if(!raw)return []
 const parsed:unknown=JSON.parse(raw)
 if(!Array.isArray(parsed)||!parsed.every(validScan))throw new Error('Pending scan storage is unreadable. Existing data is preserved; contact support.')
 return parsed
}
async function writeQueue(owner:string,items:QueuedScan[]){
 const store=await getStore()
 await store.setItem(queueKey(owner),JSON.stringify(items))
}
export interface EnqueueOutcome {
 pending:number
 droppedAtCap:number
 duplicate:boolean
}
export async function enqueueOfflineScan(owner:string,item:QueuedScan):Promise<EnqueueOutcome>{
 return serializeQueue(async()=>{
  assertOwner(owner)
  if(!validScan(item))throw new Error('Invalid pending ticket scan.')
  const queue=await readQueue(owner)
  const duplicate=queue.some(s=>s.eventId===item.eventId&&s.payload===item.payload)
  if(duplicate)return {pending:queue.length,droppedAtCap:0,duplicate:true}
  if(queue.some(s=>s.clientScanId===item.clientScanId))throw new Error('Scan identifier already queued.')
  if(queue.length>=MAX_QUEUE)throw new Error('Queue full. This scan was NOT saved. Sync existing scans first.')
  assertOwner(owner)
  await writeQueue(owner,[...queue,item])
  return {pending:queue.length+1,droppedAtCap:0,duplicate:false}
 })
}

// ─────────────────────────────────────────────────────────────── roster ───

export async function downloadRoster(owner:string,eventId: string): Promise<RosterCache> {
  assertOwner(owner)
  const transport = await getTransport()
  assertOwner(owner)
  const roster = await transport.roster(eventId,owner)
  assertOwner(owner)
  if(roster.event?.id!==eventId)throw new Error("Roster event mismatch.")
  const cache: RosterCache = {
    eventId,
    eventTitle: roster.event?.title ?? null,
    rosterVersion: roster.rosterVersion,
    savedAt: new Date().toISOString(),
    count: roster.count,
    tickets: roster.tickets.map((t) => ({ id: t.id, code: t.code, holderName: t.holderName, status: t.status })),
  }
  const store = await getStore()
  assertOwner(owner)
  await store.setItem(rosterKey(owner,eventId),JSON.stringify(cache))
  return cache
}

export async function readRoster(owner:string,eventId: string): Promise<RosterCache | null> {
  try {
    const store = await getStore()
    assertOwner(owner)
    const raw=await store.getItem(rosterKey(owner,eventId))
    assertOwner(owner)
    const cache=raw?JSON.parse(raw) as RosterCache:null
    const age=cache?Date.now()-Date.parse(cache.savedAt):Infinity
    return cache&&cache.eventId===eventId&&age>=0&&age<=MAX_ROSTER_AGE&&Array.isArray(cache.tickets)?cache:null
  } catch {
    return null
  }
}

export interface OfflineVerdict {
  /** Roster-based advisory result — the server still decides at sync time. */
  verdict: 'ROSTER_MATCH' | 'ROSTER_NOT_VALID' | 'NOT_ON_ROSTER' | 'NO_ROSTER'
  holder?: string
  status?: string
  note: string
}

/**
 * Advisory offline verification. QR payloads are "IEVX1.<ticketId>.<hmac>" —
 * the roster carries ticketId + code, so both QR and manual-code scans can be
 * matched locally. A stale roster can mislead (NOT_ON_ROSTER for a ticket sold
 * after the download) — the note says so explicitly.
 */
export function verifyOffline(roster: RosterCache | null, payload: string): OfflineVerdict {
  if (!roster) return { verdict: 'NO_ROSTER', note: 'No roster downloaded — the server verdict arrives at sync time.' }
  const trimmed = payload.trim()
  let match: RosterTicket | undefined
  const m = /^IEVX1\.([^.\s]+)\./.exec(trimmed)
  if (m) match = roster.tickets.find((t) => t.id === m[1])
  if (!match) match = roster.tickets.find((t) => t.code.toUpperCase() === trimmed.toUpperCase())
  if (!match) {
    return {
      verdict: 'NOT_ON_ROSTER',
      note: 'Not on the downloaded roster — could be an unknown code, or the roster is stale. Queued for the server verdict.',
    }
  }
  if (match.status !== 'VALID') {
    return { verdict: 'ROSTER_NOT_VALID', holder: match.holderName, status: match.status, note: `Roster says ${match.status}. Queued — the server has the final say.` }
  }
  return { verdict: 'ROSTER_MATCH', holder: match.holderName, status: match.status, note: 'Roster match (valid). Queued — the server confirms at sync time.' }
}

// ──────────────────────────────────────────────────────────── sync + report ──

async function writeReport(owner:string,report: SyncReport): Promise<void> {
  const store = await getStore()
  assertOwner(owner)
  await store.setItem(reportKey(owner), JSON.stringify(report))
}

async function readReportStrict(owner:string):Promise<SyncReport|null>{
 const store=await getStore()
 assertOwner(owner)
 const raw=await store.getItem(reportKey(owner))
 assertOwner(owner)
 if(!raw)return null
 const report=JSON.parse(raw) as SyncReport
 if(!report||!Array.isArray(report.review)||report.review.length>MAX_REPORT||!report.review.every(r=>r&&typeof r.payload==='string'&&typeof r.detail==='string'&&typeof r.syncedAt==='string'&&['DUPLICATE','INVALID','CONFLICT'].includes(r.result)))throw Error('Sync review storage is unreadable. Pending scans have been preserved.')
 return report
}
export async function readSyncReport(owner:string): Promise<SyncReport | null> {
 try{return await readReportStrict(owner)}catch{return null}
}
/** Only acknowledge the exact review the staff member saw; never remove server records. */
export async function acknowledgeSyncReview(owner:string,shown:SyncReport):Promise<SyncReport>{
 return serializeQueue(async()=>{
  const current=await readReportStrict(owner)
  if(!current||JSON.stringify(current)!==JSON.stringify(shown))throw Error('Review changed. Refresh before acknowledging.')
  const next={...current,review:[]}
  await writeReport(owner,next)
  return next
 })
}

/** Advisory verdicts from the offline queue (rendered pre-sync). */
export interface PendingVerdictRow {
  payload: string
  verdict: OfflineVerdict['verdict']
  holder?: string
  note: string
  capturedOfflineAt: string
}

/** Advisory verdicts for everything currently queued (for the review panel). */
export async function pendingVerdicts(owner:string,roster: RosterCache | null, eventId: string): Promise<PendingVerdictRow[]> {
  const queue = await readQueue(owner)
  return queue
    .filter((s) => s.eventId === eventId)
    .map((s) => {
      const v = verifyOffline(roster?.eventId===eventId?roster:null, s.payload)
      return { payload: s.payload, verdict: v.verdict, holder: v.holder, note: v.note, capturedOfflineAt: s.capturedOfflineAt }
    })
}

/**
 * Flush the queue. Per-event batches (the sync endpoint is event-scoped);
 * failed batches are retained verbatim for the next attempt — a sync is
 * only attempted on connectivity regain / app-active / explicit tap, so
 * there is no busy retry loop to back off from.
 */
export async function syncOfflineQueue(owner:string):Promise<SyncReport>{
 return serializeQueue(async()=>{
  assertOwner(owner)
  const transport=await getTransport()
  const queue=await readQueue(owner)
  let remaining=[...queue],synced=0
  // Preserve prior unreviewed exceptions; never overwrite a corrupt report.
  const previous=await readReportStrict(owner)
  let review:SyncReportEntry[]=[...(previous?.review??[])]
  const byEvent=new Map<string,QueuedScan[]>()
  for(const item of queue){const list=byEvent.get(item.eventId)??[];list.push(item);byEvent.set(item.eventId,list)}
  for(const [eventId,scans] of byEvent){
   for(let start=0;start<scans.length;){
    if(owner!==currentOwner||review.length>=MAX_REPORT)break
    // Reserve enough local review space even if every result is an exception.
    const batch=scans.slice(start,start+Math.min(200,MAX_REPORT-review.length))
    try{
     const res=await transport.sync({eventId,expectedUserId:owner,scans:batch.map(s=>({payload:s.payload,clientScanId:s.clientScanId,capturedOfflineAt:s.capturedOfflineAt}))})
     // Acknowledgements must identify the exact ordered prefix. An older
     // server without IDs cannot safely confirm removal; retain for retry.
     if(!Number.isSafeInteger(res.synced)||res.synced<1||res.synced>batch.length||!Array.isArray(res.results)||res.results.length!==res.synced||
       !res.results.every((r,i)=>r.clientScanId===batch[i]?.clientScanId&&['ADMITTED','DUPLICATE','CONFLICT','INVALID'].includes(r.result)))break
     assertOwner(owner)
     const ids=new Set(batch.slice(0,res.synced).map(s=>s.clientScanId))
     const next=remaining.filter(s=>!ids.has(s.clientScanId))
     const updated=[...review]
     for(const r of res.results)if(r.result!=='ADMITTED'&&!updated.some(entry=>entry.clientScanId===r.clientScanId&&entry.eventId===eventId))updated.push({
      clientScanId:r.clientScanId,eventId,payload:r.ticket?.code??'(no ticket)',result:r.result,detail:r.detail,holder:r.ticket?.holderName,syncedAt:new Date().toISOString(),
     })
     // Persist exception evidence first. A crash/failure before queue removal
     // retains the original scan ID; the server replay can be safely deduped.
     await writeReport(owner,{syncedAt:new Date().toISOString(),synced,retained:remaining.length,droppedAtCap:0,review:updated})
     review=updated
     assertOwner(owner)
     await writeQueue(owner,next)
     remaining=next;synced+=res.synced;start+=res.synced
     if(res.synced!==batch.length)break
    }catch{break}
   }
  }
  const report={syncedAt:new Date().toISOString(),synced,retained:remaining.length,droppedAtCap:0,review}
  if(owner===currentOwner)await writeReport(owner,report)
  return report
 })
}
