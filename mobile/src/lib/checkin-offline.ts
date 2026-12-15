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

import type { CheckinRosterResponse, CheckinSyncResponse, ScannerCaptureAuthorization } from '../api/client'
import { loadDefaultKVStore, type KVStore } from './kv-store'
import {loadProtectedCheckinStore} from './protected-checkin-store'
import {armColdCapture,coldCaptureActive,confirmColdCapture,lockColdCapture,type ColdCaptureGrant} from './cold-checkin-grant'

export interface QueuedScan {
  eventId: string
  payload: string
  clientScanId: string
  capturedOfflineAt: string
  expired?:true
  deviceSessionId?:string
}

/** A fingerprint is not a ticket credential; no ticket identity or holder name is stored. */
export type RosterTicket=CheckinRosterResponse['tickets'][number]
export interface RosterCache {
  eventId:string
  format:'proof-v1'
  salt:string
  expiresAt:string
  rosterVersion:string
  savedAt:string
  count:number
  tickets:RosterTicket[]
  captureAuthorization?:ScannerCaptureAuthorization
}

export interface SyncReportEntry {
  clientScanId?:string
  eventId?:string
  result: 'DUPLICATE'|'INVALID'|'CONFLICT'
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
const registrationKey=(owner:string,event:string)=>prefix(owner)+'scanner.'+encodeURIComponent(event)
let currentOwner:string|null=null
export function setOfflineCheckinOwner(owner:string|null){lockColdCapture();currentOwner=owner}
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
export const MAX_PENDING_AGE_MS=72*60*60*1000
const EXPIRED_PAYLOAD='[expired credential removed]'
export function pendingScanFresh(scan:QueuedScan,now=Date.now()){
 const captured=Date.parse(scan.capturedOfflineAt)
 return !scan.expired&&Number.isFinite(captured)&&captured<=now+5*60*1000&&now-captured<=MAX_PENDING_AGE_MS
}
const MAX_REPORT = 500
export const REVIEW_RETENTION_MS=7*24*60*60*1000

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
  roster(eventId: string,expectedUserId?:string,deviceSessionId?:string): Promise<CheckinRosterResponse>
  registerScanner?(eventId:string,expectedUserId:string):Promise<{deviceSessionId:string}>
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

const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value)
export function validCaptureAuthorization(value:unknown,owner:string,eventId:string,now=Date.now()):value is ScannerCaptureAuthorization{
 if(!value||typeof value!=='object')return false
 const a=value as ScannerCaptureAuthorization
 const issued=Date.parse(a.issuedAt),expires=Date.parse(a.expiresAt)
 return a.userId===owner&&a.eventId===eventId&&validId(a.deviceSessionId)&&Number.isFinite(issued)&&Number.isFinite(expires)&&issued<=now+5*60*1000&&expires>now&&expires>issued&&expires-issued<=MAX_ROSTER_AGE
}
function validScan(scan:QueuedScan):boolean{
 return Boolean(scan&&typeof scan.eventId==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(scan.eventId)&&
 typeof scan.payload==='string'&&scan.payload.trim()&&scan.payload.length<=2048&&
 typeof scan.clientScanId==='string'&&/^[a-zA-Z0-9_:\-{}]{1,128}$/.test(scan.clientScanId)&&
 typeof scan.capturedOfflineAt==='string'&&Number.isFinite(Date.parse(scan.capturedOfflineAt))&&
 (scan.deviceSessionId===undefined||validId(scan.deviceSessionId))&&
 (scan.expired===undefined||(scan.expired===true&&scan.payload===EXPIRED_PAYLOAD)))
}
async function recoverQueue(owner:string,authorize:()=>void=()=>assertOwner(owner)):Promise<QueuedScan[]>{
 authorize()
 const store=await getStore(),raw=await store.getItem(queueKey(owner))
 authorize()
 if(!raw)return []
 const parsed:unknown=JSON.parse(raw)
 if(!Array.isArray(parsed)||parsed.length>MAX_QUEUE||!parsed.every(validScan))throw new Error('Pending scan storage is unreadable. Existing data is preserved; contact support.')
 const now=Date.now()
 const recovered=parsed.map((scan:QueuedScan):QueuedScan=>pendingScanFresh(scan,now)||scan.expired?scan:{eventId:scan.eventId,clientScanId:scan.clientScanId,capturedOfflineAt:scan.capturedOfflineAt,payload:EXPIRED_PAYLOAD,expired:true,...(scan.deviceSessionId?{deviceSessionId:scan.deviceSessionId}:{})})
 if(recovered.some((row,i)=>row!==parsed[i])){authorize();await writeQueue(owner,recovered,authorize)}
 authorize()
 return recovered
}
export function readQueue(owner:string):Promise<QueuedScan[]>{return serializeQueue(()=>recoverQueue(owner))}
/** Clear only the exact expired records explicitly reviewed by the operator. */
export function clearExpiredNativeScans(owner:string,reviewedIds:string[]):Promise<number>{
 return serializeQueue(async()=>{
  const queue=await recoverQueue(owner),ids=new Set(reviewedIds)
  const next=queue.filter(row=>!row.expired||!ids.has(row.clientScanId))
  if(next.length!==queue.length)await writeQueue(owner,next)
  assertOwner(owner)
  return queue.length-next.length
 })
}
async function writeQueue(owner:string,items:QueuedScan[],authorize:()=>void=()=>assertOwner(owner)){
 const store=await getStore()
 authorize()
 await store.setItem(queueKey(owner),JSON.stringify(items))
}
export interface EnqueueOutcome {
 pending:number
 droppedAtCap:number
 duplicate:boolean
}
async function enqueueAuthorized(owner:string,item:QueuedScan,authorize:()=>void):Promise<EnqueueOutcome>{
  authorize()
  if(!validScan(item)||!pendingScanFresh(item))throw new Error('Invalid or expired pending ticket scan.')
  const queue=await recoverQueue(owner,authorize)
  const duplicate=queue.some(s=>!s.expired&&s.eventId===item.eventId&&( /^TKT-/i.test(s.payload)?s.payload.trim().toUpperCase()===item.payload.trim().toUpperCase():s.payload.trim()===item.payload.trim()))
  if(duplicate)return {pending:queue.filter(s=>!s.expired).length,droppedAtCap:0,duplicate:true}
  if(queue.some(s=>s.clientScanId===item.clientScanId))throw new Error('Scan identifier already queued.')
  if(queue.length>=MAX_QUEUE)throw new Error('Queue full. This scan was NOT saved. Sync pending scans or review expired records first.')
  authorize()
  await writeQueue(owner,[...queue,item],authorize)
  return {pending:queue.filter(s=>!s.expired).length+1,droppedAtCap:0,duplicate:false}
}
export async function enqueueOfflineScan(owner:string,item:QueuedScan):Promise<EnqueueOutcome>{return serializeQueue(()=>enqueueAuthorized(owner,item,()=>assertOwner(owner)))}
/** Enrollment must obtain a fresh server roster for the registered device. */
export async function enableColdRestartCapture(owner:string,eventId:string,allowed:()=>boolean){
 assertOwner(owner)
 if(!allowed())throw Error('Offline restart consent is required.')
 const roster=await downloadRoster(owner,eventId,true),auth=roster.captureAuthorization
 if(!validCaptureAuthorization(auth,owner,eventId))throw Error('Current scanner authorization required.')
 await armColdCapture(auth,()=>currentOwner===owner&&allowed())
 return roster
}
/** Never sets the normal session owner, reads a ticket wallet or invokes the
 * API. A biometric-unlocked grant may append only its own event/device. */
export async function enqueueColdRestartScan(grant:ColdCaptureGrant,payload:string,allowed:()=>boolean):Promise<EnqueueOutcome>{
 return serializeQueue(async()=>{
  const authorize=()=>{if(currentOwner!==null||!allowed()||!coldCaptureActive(grant))throw Error('Offline scanner is locked. No new scan was saved.')}
  authorize();await confirmColdCapture(grant);authorize()
  const crypto=await import('expo-crypto'),id=Array.from(await crypto.getRandomBytesAsync(16),b=>b.toString(16).padStart(2,'0')).join('')
  authorize()
  return enqueueAuthorized(grant.userId,{eventId:grant.eventId,deviceSessionId:grant.deviceSessionId,clientScanId:'cold-'+id,capturedOfflineAt:new Date().toISOString(),payload:payload.trim()},authorize)
 })
}

// ─────────────────────────────────────────────────────────────── roster ───

const MAX_PROOF_ROSTER=5000
const digestPattern=/^[a-f0-9]{64}$/
function validProof(cache:unknown,eventId:string,now=Date.now()):cache is RosterCache{
 if(!cache||typeof cache!=='object')return false
 const r=cache as RosterCache,age=now-Date.parse(r.savedAt),remaining=Date.parse(r.expiresAt)-now
 return r.eventId===eventId&&r.format==='proof-v1'&&typeof r.salt==='string'&&/^[a-f0-9]{32}$/.test(r.salt)&&
 typeof r.rosterVersion==='string'&&r.rosterVersion==='proof-'+r.salt&&age>=0&&age<=MAX_ROSTER_AGE&&remaining>0&&remaining<=MAX_ROSTER_AGE&&
 Array.isArray(r.tickets)&&Number.isInteger(r.count)&&r.count===r.tickets.length&&r.count<=MAX_PROOF_ROSTER&&
 r.tickets.every(t=>t&&typeof t.qrDigest==='string'&&digestPattern.test(t.qrDigest)&&(t.codeDigest===null||(typeof t.codeDigest==='string'&&digestPattern.test(t.codeDigest)))&&['VALID','NOT_VALID'].includes(t.status))
}
export async function readScannerRegistration(owner:string,eventId:string):Promise<string|undefined>{
 assertOwner(owner)
 const store=await getStore(),value=await store.getItem(registrationKey(owner,eventId))
 assertOwner(owner)
 if(value===null)return undefined
 if(!validId(value))throw Error('Saved scanner registration is unreadable. Contact your event administrator.')
 return value
}
export async function invalidateRoster(owner:string,eventId:string){
 assertOwner(owner)
 const store=await getStore()
 assertOwner(owner)
 await store.multiRemove([rosterKey(owner,eventId)])
}
export async function downloadRoster(owner:string,eventId:string,registerDevice=false):Promise<RosterCache>{
 assertOwner(owner)
 const transport=await getTransport()
 assertOwner(owner)
 const store=await getStore()
 let deviceSessionId:string|undefined
 if(registerDevice){
  assertOwner(owner)
  const existing=await store.getItem(registrationKey(owner,eventId))
  assertOwner(owner)
  if(existing!==null){if(!validId(existing))throw Error('Saved scanner registration is unreadable. Contact your event administrator.');deviceSessionId=existing}
  else{
   if(!transport.registerScanner)throw Error('Scanner registration unavailable.')
   const registered=await transport.registerScanner(eventId,owner)
   assertOwner(owner)
   if(!validId(registered.deviceSessionId))throw Error('Scanner registration failed.')
   deviceSessionId=registered.deviceSessionId
   await store.setItem(registrationKey(owner,eventId),deviceSessionId)
  }
 }
 assertOwner(owner)
 let roster:CheckinRosterResponse
 try{roster=await transport.roster(eventId,owner,deviceSessionId)}catch(error){
  if(registerDevice&&owner===currentOwner&&error&&typeof error==='object'&&'status' in error&&[401,403,404].includes(Number(error.status)))await store.multiRemove([rosterKey(owner,eventId)])
  throw error
 }
 assertOwner(owner)
 if(roster.event?.id!==eventId||!Array.isArray(roster.tickets))throw Error('Roster event or format mismatch.')
 const cache:RosterCache={eventId,format:roster.format,salt:roster.salt,expiresAt:roster.expiresAt,rosterVersion:roster.rosterVersion,savedAt:new Date().toISOString(),count:roster.count,tickets:roster.tickets.map(t=>({qrDigest:t.qrDigest,codeDigest:t.codeDigest,status:t.status}))}
 if(!validProof(cache,eventId))throw Error('Roster proof is invalid or expired.')
 if(registerDevice){
  const auth=roster.captureAuthorization
  if(!validCaptureAuthorization(auth,owner,eventId)||auth.deviceSessionId!==deviceSessionId||auth.expiresAt!==cache.expiresAt)throw Error('Scanner capture authorization unavailable. Update the server and reconnect.')
  cache.captureAuthorization={userId:auth.userId,eventId:auth.eventId,deviceSessionId:auth.deviceSessionId,issuedAt:auth.issuedAt,expiresAt:auth.expiresAt}
 }
 assertOwner(owner)
 await store.setItem(rosterKey(owner,eventId),JSON.stringify(cache))
 return cache
}
export async function readRoster(owner:string,eventId:string):Promise<RosterCache|null>{
 try{
  const store=await getStore()
  assertOwner(owner)
  const key=rosterKey(owner,eventId),raw=await store.getItem(key)
  assertOwner(owner)
  if(!raw)return null
  const cache:unknown=JSON.parse(raw)
  if(!validProof(cache,eventId)){
   // Never use or retain legacy bearer-code rosters after this upgrade.
   assertOwner(owner)
   await store.multiRemove([key])
   return null
  }
  // Reproject even a tampered cache; never retain or expose extra fields.
  const auth=cache.captureAuthorization
  const captureAuthorization=validCaptureAuthorization(auth,owner,eventId)&&auth.expiresAt===cache.expiresAt&&auth.deviceSessionId===await store.getItem(registrationKey(owner,eventId))?{userId:auth.userId,eventId:auth.eventId,deviceSessionId:auth.deviceSessionId,issuedAt:auth.issuedAt,expiresAt:auth.expiresAt}:undefined
  assertOwner(owner)
  return {eventId,format:cache.format,salt:cache.salt,expiresAt:cache.expiresAt,rosterVersion:cache.rosterVersion,savedAt:cache.savedAt,count:cache.count,tickets:cache.tickets.map(t=>({qrDigest:t.qrDigest,codeDigest:t.codeDigest,status:t.status})),...(captureAuthorization?{captureAuthorization}:{})}
 }catch{return null}
}
export interface OfflineVerdict {
 verdict:'ROSTER_MATCH'|'ROSTER_NOT_VALID'|'NOT_ON_ROSTER'|'NO_ROSTER'
 holder?:string
 status?:string
 note:string
}
/** Exact credential match, not ticket-ID match. The snapshot can be stale.
 * No server admission or signature authority is transferred to the device. */
export async function verifyOffline(roster:RosterCache|null,payload:string):Promise<OfflineVerdict>{
 if(!roster||!validProof(roster,roster.eventId))return {verdict:'NO_ROSTER',note:'No current roster downloaded — the server verdict arrives at sync time.'}
 const raw=payload.trim()
 const qr=/^IEVX1\.[A-Za-z0-9_-]{1,128}\.[a-f0-9]{24}$/.test(raw)
 const code=/^TKT-[a-f0-9]{14}$/i.test(raw)
 if(!qr&&!code)return {verdict:'NOT_ON_ROSTER',note:'Credential cannot be verified against this roster. Queued for the server verdict.'}
 let digest:string
 try{
  const value=JSON.stringify(['ieventplux-roster-proof-v1',roster.eventId,roster.salt,qr?raw:raw.toUpperCase()])
  if(globalThis.crypto?.subtle){
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
   digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
  }else{
   const Crypto=await import('expo-crypto')
   digest=await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,value)
  }
 }catch{return {verdict:'NO_ROSTER',note:'Local credential verification unavailable — the server verdict arrives at sync time.'}}
 if(!validProof(roster,roster.eventId))return {verdict:'NO_ROSTER',note:'Roster expired — the server verdict arrives at sync time.'}
 const match=roster.tickets.find(t=>(qr?t.qrDigest:t.codeDigest)===digest)
 if(!match)return {verdict:'NOT_ON_ROSTER',note:'Credential not on the downloaded roster — the snapshot may be stale. Queued for the server verdict.'}
 if(match.status!=='VALID')return {verdict:'ROSTER_NOT_VALID',status:match.status,note:'Roster marks this credential ineligible. Queued — the server has the final say.'}
 return {verdict:'ROSTER_MATCH',status:match.status,note:'Exact credential matched the downloaded roster. Pending — only the server can confirm admission.'}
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
 const stored=JSON.parse(raw) as SyncReport
 const validReference=(value:unknown)=>value===undefined||(typeof value==='string'&&/^[a-zA-Z0-9_:-]{1,200}$/.test(value))
 const validDate=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))
 const validCount=(value:unknown)=>Number.isSafeInteger(value)&&Number(value)>=0&&Number(value)<=MAX_QUEUE
 if(!stored||!validDate(stored.syncedAt)||![stored.synced,stored.retained,stored.droppedAtCap].every(validCount)||!Array.isArray(stored.review)||stored.review.length>MAX_REPORT||!stored.review.every(r=>r&&validReference(r.clientScanId)&&validReference(r.eventId)&&validDate(r.syncedAt)&&['DUPLICATE','INVALID','CONFLICT'].includes(r.result)))throw Error('Sync review storage is unreadable. Pending scans have been preserved.')
 const now=Date.now()
 // Reproject legacy review rows, even if they contain ticket credentials,
 // holder names or server text. Expired operational metadata is discarded.
 const report:SyncReport={syncedAt:stored.syncedAt,synced:stored.synced,retained:stored.retained,droppedAtCap:stored.droppedAtCap,review:stored.review.filter(row=>Date.parse(row.syncedAt)<=now+5*60*1000&&now-Date.parse(row.syncedAt)<=REVIEW_RETENTION_MS).map(row=>({
  ...(row.clientScanId===undefined?{}:{clientScanId:row.clientScanId}),
  ...(row.eventId===undefined?{}:{eventId:row.eventId}),
  result:row.result,syncedAt:row.syncedAt,
 }))}
 if(JSON.stringify(report)!==JSON.stringify(stored))await writeReport(owner,report)
 assertOwner(owner)
 return report
}
export async function readSyncReport(owner:string): Promise<SyncReport | null> {
 try{return await serializeQueue(()=>readReportStrict(owner))}catch{return null}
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
  const rows=await Promise.all(queue.filter(s=>s.eventId===eventId&&!s.expired).map(async s=>{
    const v=await verifyOffline(roster?.eventId===eventId?roster:null,s.payload)
    return {payload:s.payload,verdict:v.verdict,note:v.note,capturedOfflineAt:s.capturedOfflineAt}
  }))
  assertOwner(owner)
  return rows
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
  const queue=await recoverQueue(owner)
  let remaining=[...queue],synced=0
  // Preserve prior unreviewed exceptions; never overwrite a corrupt report.
  const previous=await readReportStrict(owner)
  let review:SyncReportEntry[]=[...(previous?.review??[])]
  const byEvent=new Map<string,QueuedScan[]>()
  for(const item of queue){if(item.expired)continue;const key=JSON.stringify([item.eventId,item.deviceSessionId??null]);const list=byEvent.get(key)??[];list.push(item);byEvent.set(key,list)}
  for(const scans of byEvent.values()){
   const {eventId,deviceSessionId}=scans[0]!
   for(let start=0;start<scans.length;){
    if(owner!==currentOwner||review.length>=MAX_REPORT)break
    // Reserve enough local review space even if every result is an exception.
    const batch=scans.slice(start,start+Math.min(200,MAX_REPORT-review.length))
    if(batch.some(scan=>!pendingScanFresh(scan)))break
    try{
     const res=await transport.sync({eventId,expectedUserId:owner,...(deviceSessionId?{deviceSessionId}:{}),scans:batch.map(s=>({payload:s.payload,clientScanId:s.clientScanId,capturedOfflineAt:s.capturedOfflineAt}))})
     // Acknowledgements must identify the exact ordered prefix. An older
     // server without IDs cannot safely confirm removal; retain for retry.
     if(!Number.isSafeInteger(res.synced)||res.synced<1||res.synced>batch.length||!Array.isArray(res.results)||res.results.length!==res.synced||
       !res.results.every((r,i)=>r.clientScanId===batch[i]?.clientScanId&&['ADMITTED','DUPLICATE','CONFLICT','INVALID'].includes(r.result)))break
     assertOwner(owner)
     const ids=new Set(batch.slice(0,res.synced).map(s=>s.clientScanId))
     const next=remaining.filter(s=>!ids.has(s.clientScanId))
     const updated=[...review]
     for(const r of res.results)if(r.result!=='ADMITTED'&&!updated.some(entry=>entry.clientScanId===r.clientScanId&&entry.eventId===eventId))updated.push({
      clientScanId:r.clientScanId,eventId,result:r.result,syncedAt:new Date().toISOString(),
     })
     // Persist exception evidence first. A crash/failure before queue removal
     // retains the original scan ID; the server replay can be safely deduped.
     await writeReport(owner,{syncedAt:new Date().toISOString(),synced,retained:remaining.filter(s=>!s.expired).length,droppedAtCap:0,review:updated})
     review=updated
     assertOwner(owner)
     await writeQueue(owner,next)
     remaining=next;synced+=res.synced;start+=res.synced
     if(res.synced!==batch.length)break
    }catch{break}
   }
  }
  const report={syncedAt:new Date().toISOString(),synced,retained:remaining.filter(s=>!s.expired).length,droppedAtCap:0,review}
  if(owner===currentOwner)await writeReport(owner,report)
  return report
 })
}
