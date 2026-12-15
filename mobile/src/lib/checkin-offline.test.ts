/**
 * Unit tests for the offline check-in queue (src/lib/checkin-offline.ts).
 *
 * Runs under Bun's built-in runner (`bun test`) — no Jest, no extra npm
 * dependencies, no react-native: AsyncStorage and the api client are
 * replaced through the library's own injection seams with an in-memory
 * Map-backed KVStore and a scripted fake transport. The React Native
 * defaults (real AsyncStorage + real api client) are exercised by the app
 * itself — a device/emulator is the documented external blocker for that
 * half of the story, so these tests are the maximum verifiable substitute.
 *
 * Semantics notes (what these tests pin down, honestly):
 *  - Local dedup is by (eventId, payload) — the queue's own hygiene. The
 *    server-side idempotency key (clientScanId) stays unique per submission;
 *    the queue deliberately does NOT dedup on it.
 *  - droppedAtCap is an ENQUEUE-time counter (EnqueueOutcome): the cap is
 *    enforced while appending, and the outcome tells the banner. A sync can
 *    never itself exceed the cap, so syncOfflineQueue reports 0 there.
 */

import { beforeEach, describe, expect, test } from 'bun:test'
import {createHash} from 'node:crypto'

import {
  downloadRoster,
  acknowledgeSyncReview,
  enqueueOfflineScan,
  pendingVerdicts,
  readQueue,
  readRoster,
  readSyncReport,
  REVIEW_RETENTION_MS,
  setOfflineStore,
  setOfflineCheckinOwner,
  legacyCheckinPendingExists,
  clearCheckinCache,
  clearExpiredNativeScans,
  validCaptureAuthorization,
  readScannerRegistration,
  pendingScanFresh,
  MAX_PENDING_AGE_MS,
  setOfflineTransport,
  syncOfflineQueue,
  verifyOffline,
  type CheckinSyncRequest,
  type CheckinTransport,
  type QueuedScan,
  type RosterCache,
} from './checkin-offline'
import type { CheckinRosterResponse, CheckinSyncResponse, ScanResult } from '../api/client'
import type { KVStore } from './kv-store'

// ─────────────────────────────────────────────────── fakes (no RN here) ────

/** In-memory Map-backed KVStore standing in for AsyncStorage. */
class MemoryKVStore implements KVStore {
  readonly map = new Map<string, string>()

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value)
  }

  async getAllKeys(): Promise<string[]> {
    return Array.from(this.map.keys())
  }

  async multiRemove(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.map.delete(key)
  }
}

/** KVStore whose reads always fail — mirrors a dead storage layer. */
class BrokenKVStore extends MemoryKVStore {
  override async getItem(): Promise<string | null> {
    throw new Error('storage read failed')
  }
}

/**
 * Scripted stand-in for api.checkin: records every sync request and replies
 * per event with a configured response; events without a configured response
 * throw, simulating connectivity loss mid-flush.
 */
class FakeTransport implements CheckinTransport {
  readonly syncRequests: CheckinSyncRequest[] = []
  readonly syncResponses = new Map<string, CheckinSyncResponse>()
  rosterResponse: CheckinRosterResponse | null = null

  async roster(): Promise<CheckinRosterResponse> {
    if (!this.rosterResponse) throw new Error('no roster response configured')
    return this.rosterResponse
  }

  async sync(payload: CheckinSyncRequest): Promise<CheckinSyncResponse> {
    this.syncRequests.push(payload)
    const response = this.syncResponses.get(payload.eventId)
    if (!response) throw new Error(`simulated connectivity loss for ${payload.eventId}`)
    return {...response,results:response.results.map((r,i)=>({...r,clientScanId:r.clientScanId??payload.scans[i]?.clientScanId}))}
  }
}

let storage: MemoryKVStore
let transport: FakeTransport

beforeEach(() => {
  storage = new MemoryKVStore()
  transport = new FakeTransport()
  setOfflineCheckinOwner("staff-a")
  setOfflineStore(storage)
  setOfflineTransport(transport)
})

// ─────────────────────────────────────────────────────────── test data ────

const T0 = Date.now()-60*60*1000

function scan(n: number, eventId = 'event-1'): QueuedScan {
  return {
    eventId,
    payload: `IEVX1.ticket-${eventId}-${n}.sig${n}`,
    clientScanId: `scan-${eventId}-${n}`,
    capturedOfflineAt: new Date(T0 + n * 1000).toISOString(),
  }
}

const salt='0123456789abcdef0123456789abcdef'
const qrValid='IEVX1.ticket-qr.'+'a'.repeat(24)
const qrUsed='IEVX1.ticket-used.'+'b'.repeat(24)
const codeValid='TKT-1234567890ABCD'
const codeUsed='TKT-ABCDEF12345678'
const fingerprint=(raw:string,event='event-1')=>createHash('sha256').update(JSON.stringify(['ieventplux-roster-proof-v1',event,salt,raw])).digest('hex')
function rosterCache(tickets:RosterCache['tickets']):RosterCache{
 return {eventId:'event-1',format:'proof-v1',salt,rosterVersion:'proof-'+salt,savedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString(),count:tickets.length,tickets}
}
const proofRows:RosterCache['tickets']=[
 {qrDigest:fingerprint(qrValid),codeDigest:fingerprint(codeValid),status:'VALID'},
 {qrDigest:fingerprint(qrUsed),codeDigest:fingerprint(codeUsed),status:'NOT_VALID'},
]

function admitted(detail: string): ScanResult {
  return { result: 'ADMITTED', detail }
}

function nonAdmitted(result: 'DUPLICATE' | 'CONFLICT' | 'INVALID', code: string, detail: string): ScanResult {
  return {
    result,
    detail,
    ticket: { code, holderName: `Holder ${code}`, ticketType: 'GA', checkedInAt: null },
  }
}

// ─────────────────────────────────────────────────────────────── queue ────

describe('checkin-offline queue', () => {
  test('readQueue is empty when nothing was ever enqueued', async () => {
    expect(await readQueue("staff-a")).toEqual([])
  })

  test('enqueue persists the scan verbatim and reports the new pending count', async () => {
    const item = scan(1)
    const outcome = await enqueueOfflineScan("staff-a",item)
    expect(outcome).toEqual({ pending: 1, droppedAtCap: 0, duplicate: false })

    const stored = await readQueue("staff-a")
    expect(stored).toHaveLength(1)
    expect(stored[0]).toEqual(item) // JSON round-trip preserves every field
  })

  test('re-scanning the same payload for the same event is a duplicate regardless of clientScanId', async () => {
    await enqueueOfflineScan("staff-a",scan(1))
    // Same (eventId, payload), brand-new idempotency key — queue dedup still fires.
    const again: QueuedScan = { ...scan(1), clientScanId: 'scan-OTHER' }
    const outcome = await enqueueOfflineScan("staff-a",again)
    expect(outcome).toEqual({ pending: 1, droppedAtCap: 0, duplicate: true })
    expect(await readQueue("staff-a")).toHaveLength(1)
    // The first submission's clientScanId is the one kept for the server replay.
    expect((await readQueue("staff-a"))[0]?.clientScanId).toBe('scan-event-1-1')
  })

  test('the same payload on a different event is NOT a duplicate', async () => {
    await enqueueOfflineScan("staff-a",scan(1))
    const outcome = await enqueueOfflineScan("staff-a",scan(1, 'event-2'))
    expect(outcome).toEqual({ pending: 2, droppedAtCap: 0, duplicate: false })
    expect((await readQueue("staff-a")).map((s) => s.eventId)).toEqual(['event-1', 'event-2'])
  })

  test('recycled identifiers are refused and pending scans are preserved',async()=>{
    await enqueueOfflineScan("staff-a",scan(1))
    await expect(enqueueOfflineScan("staff-a",{...scan(2),clientScanId:scan(1).clientScanId})).rejects.toThrow()
    expect(await readQueue("staff-a")).toEqual([scan(1)])
  })
  test('queue capacity refuses new capture rather than evicting the oldest',async()=>{
    for(let i=0;i<500;i++)await enqueueOfflineScan("staff-a",scan(i))
    await expect(enqueueOfflineScan("staff-a",scan(500))).rejects.toThrow('Queue full')
    const queue=await readQueue("staff-a")
    expect(queue.length).toBe(500)
    expect(queue[0]).toEqual(scan(0))
    expect(queue[499]).toEqual(scan(499))
  })

  test('FIFO drain order: a successful flush replays the batch in capture order and empties the queue', async () => {
    await enqueueOfflineScan("staff-a",scan(1))
    await enqueueOfflineScan("staff-a",scan(2))
    await enqueueOfflineScan("staff-a",scan(3))
    expect((await readQueue("staff-a")).map((s) => s.clientScanId)).toEqual([
      'scan-event-1-1',
      'scan-event-1-2',
      'scan-event-1-3',
    ])

    transport.syncResponses.set('event-1', {
      synced: 3,
      results: [admitted('first'), admitted('second'), admitted('third')],
    })
    const report = await syncOfflineQueue("staff-a")

    // The transport saw the batch in capture order.
    expect(transport.syncRequests).toHaveLength(1)
    expect(transport.syncRequests[0]?.scans.map((s) => s.clientScanId)).toEqual([
      'scan-event-1-1',
      'scan-event-1-2',
      'scan-event-1-3',
    ])
    expect(report.synced).toBe(3)
    expect(await readQueue("staff-a")).toEqual([])
  })
})

// ───────────────────────────────────────────── advisory roster verdicts ───

describe('checkin-offline advisory verdicts',()=>{
 test('no roster or stale roster gives no local verdict',async()=>{
  expect((await verifyOffline(null,'anything')).verdict).toBe('NO_ROSTER')
  expect((await verifyOffline({...rosterCache(proofRows),expiresAt:new Date(Date.now()-1).toISOString()},qrValid)).verdict).toBe('NO_ROSTER')
 })
 test('exact signed QR matches but forged signature and ticket ID do not',async()=>{
  const roster=rosterCache(proofRows)
  expect((await verifyOffline(roster,qrValid)).verdict).toBe('ROSTER_MATCH')
  expect((await verifyOffline(roster,'IEVX1.ticket-qr.'+'0'.repeat(24))).verdict).toBe('NOT_ON_ROSTER')
  expect((await verifyOffline(roster,'IEVX1.ticket-qr.deadbeef')).verdict).toBe('NOT_ON_ROSTER')
  expect((await verifyOffline({...roster,eventId:'other'},qrValid)).verdict).toBe('NOT_ON_ROSTER')
  expect((await verifyOffline(roster,qrValid)).holder).toBeUndefined()
 })
 test('manual code normalizes case and only platform format is eligible',async()=>{
  expect((await verifyOffline(rosterCache(proofRows),codeValid.toLowerCase())).verdict).toBe('ROSTER_MATCH')
  expect((await verifyOffline(rosterCache(proofRows),'QR-CODE-1')).verdict).toBe('NOT_ON_ROSTER')
 })
 test('exact ineligible credential returns advisory NOT_VALID',async()=>{
  const result=await verifyOffline(rosterCache(proofRows),qrUsed)
  expect(result.verdict).toBe('ROSTER_NOT_VALID');expect(result.status).toBe('NOT_VALID')
 })
 test('pendingVerdicts keeps event scope and FIFO order',async()=>{
  await enqueueOfflineScan('staff-a',scan(1))
  await enqueueOfflineScan('staff-a',{...scan(2),payload:codeValid})
  await enqueueOfflineScan('staff-a',scan(1,'event-2'))
  const rows=await pendingVerdicts('staff-a',rosterCache(proofRows),'event-1')
  expect(rows).toHaveLength(2)
  expect(rows[0]?.verdict).toBe('NOT_ON_ROSTER')
  expect(rows[1]?.verdict).toBe('ROSTER_MATCH')
  expect(rows[1]?.holder).toBeUndefined()
  expect(rows[1]?.capturedOfflineAt).toBe(scan(2).capturedOfflineAt)
 })
})
describe('checkin-offline roster cache',()=>{
 test('readRoster returns null before download',async()=>{expect(await readRoster('staff-a','event-1')).toBeNull()})
 test('download persists only credential fingerprints and advisory eligibility',async()=>{
  const fixture=rosterCache(proofRows)
  transport.rosterResponse={event:{id:'event-1'},format:fixture.format,salt,expiresAt:fixture.expiresAt,rosterVersion:fixture.rosterVersion,count:2,tickets:proofRows,note:'server-only note'}
  const cache=await downloadRoster('staff-a','event-1')
  expect(cache.tickets).toEqual(proofRows)
  expect(await readRoster('staff-a','event-1')).toEqual(cache)
  expect(Object.keys(cache).sort()).toEqual(['count','eventId','format','salt','expiresAt','rosterVersion','savedAt','tickets'].sort())
  const raw=await storage.getItem('ieventplux.checkin.v2.staff-a.roster.event-1')
  expect(raw).not.toContain(qrValid);expect(raw).not.toContain(codeValid);expect(raw).not.toContain('holderName')
 })
 test('legacy plaintext and expired caches are not reused',async()=>{
  const key='ieventplux.checkin.v2.staff-a.roster.event-1'
  await storage.setItem(key,JSON.stringify({eventId:'event-1',savedAt:new Date().toISOString(),tickets:[{id:'t1',code:'C1',holderName:'Synthetic',status:'VALID'}]}))
  expect(await readRoster('staff-a','event-1')).toBeNull()
  expect(await storage.getItem(key)).toBeNull()
  await storage.setItem(key,'{not json')
  expect(await readRoster('staff-a','event-1')).toBeNull()
 })
})

describe('checkin-offline flush + sync report', () => {
  test('a successful flush drains the queue, sums synced counts per event batch and persists the report', async () => {
    await enqueueOfflineScan("staff-a",scan(1, 'event-1'))
    await enqueueOfflineScan("staff-a",scan(2, 'event-1'))
    await enqueueOfflineScan("staff-a",scan(1, 'event-2'))

    transport.syncResponses.set('event-1', { synced: 2, results: [admitted('ok 1'), admitted('ok 2')] })
    transport.syncResponses.set('event-2', { synced: 1, results: [admitted('ok 3')] })

    const report = await syncOfflineQueue("staff-a")

    expect(report.synced).toBe(3) // 2 + 1 across the two per-event batches
    expect(report.retained).toBe(0)
    expect(report.droppedAtCap).toBe(0) // drops are counted at enqueue time, not by the flush
    expect(report.review).toEqual([])
    expect(await readQueue("staff-a")).toEqual([])

    const persisted = await readSyncReport("staff-a")
    expect(persisted).toEqual(report) // the report itself survives as JSON
  })

  test('non-ADMITTED results (DUPLICATE/CONFLICT/INVALID) are retained for review without code, holder or free text', async () => {
    for (const n of [1, 2, 3, 4]) await enqueueOfflineScan("staff-a",scan(n, 'event-1'))
    transport.syncResponses.set('event-1', {
      synced: 4,
      results: [
        admitted('first scan admitted'),
        nonAdmitted('DUPLICATE', 'DUP-1', 'Ticket already admitted earlier'),
        nonAdmitted('CONFLICT', 'CON-1', 'Status changed since the scan'),
        nonAdmitted('INVALID', 'INV-1', 'Signature rejected'),
      ],
    })

    const report = await syncOfflineQueue("staff-a")

    expect(report.synced).toBe(4)
    expect(report.review).toHaveLength(3)
    expect(report.review.map((r) => r.result)).toEqual(['DUPLICATE', 'CONFLICT', 'INVALID'])
    for (const entry of report.review) {
      expect(entry).not.toHaveProperty('holder')
      expect(entry).not.toHaveProperty('payload')
      expect(entry).not.toHaveProperty('detail')
      expect(entry.syncedAt).toBeTruthy()
    }
    const duplicate = report.review[0]
    expect(duplicate?.clientScanId).toBe('scan-event-1-2')
    expect(JSON.stringify(report)).not.toContain('DUP-1')
    expect(JSON.stringify(report)).not.toContain('Ticket already admitted earlier')
    expect(await readQueue("staff-a")).toEqual([])
  })

  test('an INVALID result without a ticket retains a scan reference', async () => {
    await enqueueOfflineScan("staff-a",scan(1, 'event-1'))
    transport.syncResponses.set('event-1', {
      synced: 1,
      results: [{ result: 'INVALID', detail: 'QR payload unparseable' }],
    })

    const report = await syncOfflineQueue("staff-a")
    expect(report.review[0]?.clientScanId).toBe('scan-event-1-1')
    expect(report.review[0]?.result).toBe('INVALID')
    expect(JSON.stringify(report)).not.toContain('QR payload unparseable')
  })

  test('a failing batch is retained verbatim in FIFO order for the next flush', async () => {
    const original = [scan(1), scan(2), scan(3)]
    for (const s of original) await enqueueOfflineScan("staff-a",s)

    // FakeTransport throws for event-1 (no response configured).
    const report = await syncOfflineQueue("staff-a")

    expect(report.synced).toBe(0)
    expect(report.retained).toBe(3)
    expect(report.review).toEqual([])
    expect(await readQueue("staff-a")).toEqual(original)
  })

  test('mixed flush: the successful event drains, the failing event stays queued verbatim', async () => {
    await enqueueOfflineScan("staff-a",scan(1, 'event-ok'))
    await enqueueOfflineScan("staff-a",scan(2, 'event-ok'))
    await enqueueOfflineScan("staff-a",scan(1, 'event-dead'))
    transport.syncResponses.set('event-ok', { synced: 2, results: [admitted('ok'), admitted('ok')] })

    const report = await syncOfflineQueue("staff-a")

    expect(report.synced).toBe(2)
    expect(report.retained).toBe(1)
    const queue = await readQueue("staff-a")
    expect(queue).toHaveLength(1)
    expect(queue[0]?.eventId).toBe('event-dead')
    expect(queue[0]?.clientScanId).toBe('scan-event-dead-1')
  })

  test('all 45 exceptions remain reviewable and survive an empty follow-up sync', async () => {
    for (let i = 0; i < 45; i++) await enqueueOfflineScan("staff-a",scan(i, 'event-1'))
    transport.syncResponses.set('event-1', {
      synced: 45,
      results: Array.from({ length: 45 }, (_, i) => nonAdmitted('INVALID', `INV-${i}`, `bad ${i}`)),
    })

    const report = await syncOfflineQueue("staff-a")
    expect(report.review).toHaveLength(45)
    expect(report.review[0]?.clientScanId).toBe('scan-event-1-0')
    expect(report.review[44]?.clientScanId).toBe('scan-event-1-44')
    expect((await syncOfflineQueue('staff-a')).review).toEqual(report.review)
    const shown=(await readSyncReport('staff-a'))!
    await expect(acknowledgeSyncReview('staff-a',{...shown,syncedAt:'stale'})).rejects.toThrow()
    expect((await acknowledgeSyncReview('staff-a',shown)).review).toEqual([])
    expect((await readSyncReport('staff-a'))?.review).toEqual([])
  })

  test('readSyncReport is null before the first flush and degrades to null on corrupted storage', async () => {
    expect(await readSyncReport("staff-a")).toBeNull()
    await storage.setItem('ieventplux.checkin.v2.staff-a.report', 'not-json{')
    expect(await readSyncReport("staff-a")).toBeNull()
  })

  test('readQueue refuses corrupted storage without overwriting it', async () => {
    await storage.setItem('ieventplux.checkin.v2.staff-a.queue', 'nope')
    await expect(readQueue("staff-a")).rejects.toThrow()
    await expect(enqueueOfflineScan("staff-a",scan(1))).rejects.toThrow()
    expect(await storage.getItem('ieventplux.checkin.v2.staff-a.queue')).toBe('nope')
  })

  test('storage failure refuses queue access while report and roster are unavailable', async () => {
    setOfflineStore(new BrokenKVStore())
    await expect(readQueue("staff-a")).rejects.toThrow()
    expect(await readSyncReport("staff-a")).toBeNull()
    expect(await readRoster("staff-a",'event-1')).toBeNull()
  })
})

test('account change isolates queue roster and report; legacy ownerless records are never imported',async()=>{
 await enqueueOfflineScan('staff-a',scan(1))
 await storage.setItem('ieventplux.checkin.offlineQueue',JSON.stringify([scan(9)]))
 expect(await legacyCheckinPendingExists()).toBe(true)
 setOfflineCheckinOwner('staff-b')
 expect(await readQueue('staff-b')).toEqual([])
 await expect(readQueue('staff-a')).rejects.toThrow('account changed')
 await syncOfflineQueue('staff-b')
 expect(transport.syncRequests.length).toBe(0)
 setOfflineCheckinOwner('staff-a')
 expect(await readQueue('staff-a')).toEqual([scan(1)])
 await clearCheckinCache('staff-a')
 expect(await readQueue('staff-a')).toEqual([scan(1)])
 expect(await storage.getItem('ieventplux.checkin.offlineQueue')).not.toBeNull()
})
test('partial or incorrect response cannot discard pending scans',async()=>{
 for(let i=0;i<3;i++)await enqueueOfflineScan('staff-a',scan(i))
 transport.syncResponses.set('event-1',{synced:1,results:[admitted('ok')]})
 expect((await syncOfflineQueue('staff-a')).retained).toBe(2)
 transport.syncResponses.set('event-1',{synced:1,results:[{...admitted('bad id'),clientScanId:'unrelated'}]})
 expect((await syncOfflineQueue('staff-a')).retained).toBe(2)
 expect(await readQueue('staff-a')).toEqual([scan(1),scan(2)])
})
test('bounded 200-scan batches acknowledge every exact id and do not lose remainder',async()=>{
 for(let i=0;i<405;i++)await enqueueOfflineScan('staff-a',scan(i))
 const batches:number[]=[]
 transport.sync=async req=>{
  batches.push(req.scans.length)
  expect(req.expectedUserId).toBe('staff-a')
  return {synced:req.scans.length,results:req.scans.map(x=>({result:'ADMITTED',detail:'ok',clientScanId:x.clientScanId}))}
 }
 expect((await syncOfflineQueue('staff-a')).synced).toBe(405)
 expect(batches).toEqual([200,200,5])
 expect(await readQueue('staff-a')).toEqual([])
})
test('expired roster is not returned to UI',async()=>{
 await storage.setItem('ieventplux.checkin.v2.staff-a.roster.event-1',JSON.stringify({...rosterCache([]),expiresAt:new Date(Date.now()-1000).toISOString()}))
 expect(await readRoster('staff-a','event-1')).toBeNull()
})
test('concurrent writes are serialized and no unacknowledged scan disappears',async()=>{
 await Promise.all([enqueueOfflineScan('staff-a',scan(1)),enqueueOfflineScan('staff-a',scan(2))])
 expect(await readQueue('staff-a')).toEqual([scan(1),scan(2)])
})

test('full review retains further pending scans until explicit review acknowledgement',async()=>{
 for(let i=0;i<500;i++)await enqueueOfflineScan('staff-a',scan(i))
 transport.sync=async req=>({synced:req.scans.length,results:req.scans.map(s=>({result:'INVALID',detail:'invalid',clientScanId:s.clientScanId}))})
 expect((await syncOfflineQueue('staff-a')).review).toHaveLength(500)
 await enqueueOfflineScan('staff-a',scan(501))
 const calls=transport.syncRequests.length
 const held=await syncOfflineQueue('staff-a')
 expect(held.synced).toBe(0);expect(held.retained).toBe(1);expect(held.review).toHaveLength(500)
 expect(transport.syncRequests.length).toBe(calls)
 await acknowledgeSyncReview('staff-a',held)
 expect((await syncOfflineQueue('staff-a')).synced).toBe(1)
})
test('failed review persistence does not acknowledge or discard a scan',async()=>{
 const item=scan(1);await enqueueOfflineScan('staff-a',item)
 transport.syncResponses.set('event-1',{synced:1,results:[nonAdmitted('INVALID','INV-1','invalid')]})
 const write=storage.setItem.bind(storage)
 storage.setItem=async(key,value)=>{if(key.endsWith('.report'))throw Error('storage full');await write(key,value)}
 await expect(syncOfflineQueue('staff-a')).rejects.toThrow()
 expect(await readQueue('staff-a')).toEqual([item])
 storage.setItem=write
 expect((await syncOfflineQueue('staff-a')).review).toHaveLength(1)
 expect(await readQueue('staff-a')).toEqual([])
})
test('failed queue write after review persistence preserves evidence and exact replay is deduped',async()=>{
 const item=scan(1);await enqueueOfflineScan('staff-a',item)
 transport.syncResponses.set('event-1',{synced:1,results:[nonAdmitted('INVALID','INV-1','invalid')]})
 const write=storage.setItem.bind(storage)
 storage.setItem=async(key,value)=>{if(key.endsWith('.queue'))throw Error('storage full');await write(key,value)}
 const first=await syncOfflineQueue('staff-a')
 expect(first.retained).toBe(1);expect(first.review).toHaveLength(1)
 storage.setItem=write
 const second=await syncOfflineQueue('staff-a')
 expect(second.synced).toBe(1);expect(second.review).toHaveLength(1);expect(await readQueue('staff-a')).toEqual([])
})

test('native pending credentials expire into metadata-only records without being replayed',async()=>{
 const old={...scan(1),capturedOfflineAt:new Date(Date.now()-MAX_PENDING_AGE_MS-60000).toISOString()}
 const current=scan(2)
 await storage.setItem('ieventplux.checkin.v2.staff-a.queue',JSON.stringify([old,current]))
 const recovered=await readQueue('staff-a')
 expect(recovered[0]?.expired).toBe(true)
 expect(recovered[0]?.clientScanId).toBe(old.clientScanId)
 expect(recovered[0]?.payload).not.toContain(old.payload)
 expect(await storage.getItem('ieventplux.checkin.v2.staff-a.queue')).not.toContain(old.payload)
 await expect(enqueueOfflineScan('staff-a',old)).rejects.toThrow('expired')
 transport.syncResponses.set('event-1',{synced:1,results:[admitted('current scan')]})
 const result=await syncOfflineQueue('staff-a')
 expect(result.synced).toBe(1)
 expect(transport.syncRequests.flatMap(req=>req.scans.map(s=>s.clientScanId))).toEqual([current.clientScanId])
 expect((await readQueue('staff-a'))[0]?.expired).toBe(true)
 expect(await clearExpiredNativeScans('staff-a',[current.clientScanId])).toBe(0)
 expect(await clearExpiredNativeScans('staff-a',[old.clientScanId])).toBe(1)
 expect(await readQueue('staff-a')).toEqual([])
})
test('expiry boundary and future timestamp guard',()=>{
 const now=Date.now()
 expect(pendingScanFresh({...scan(1),capturedOfflineAt:new Date(now-MAX_PENDING_AGE_MS).toISOString()},now)).toBe(true)
 expect(pendingScanFresh({...scan(1),capturedOfflineAt:new Date(now-MAX_PENDING_AGE_MS-1).toISOString()},now)).toBe(false)
 expect(pendingScanFresh({...scan(1),capturedOfflineAt:new Date(now+5*60*1000+1).toISOString()},now)).toBe(false)
})

test('registered device authorization is event/account bounded and reused without silently re-registering',async()=>{
 const base=rosterCache(proofRows),expiresAt=base.expiresAt
 let registrations=0,requestedDevice:string|undefined
 const captureAuthorization={userId:'staff-a',eventId:'event-1',deviceSessionId:'scanner-a',issuedAt:base.savedAt,expiresAt}
 setOfflineTransport({
  registerScanner:async(event,owner)=>{expect(event).toBe('event-1');expect(owner).toBe('staff-a');registrations++;return {deviceSessionId:'scanner-a'}},
  roster:async(_event,_owner,device)=>{requestedDevice=device;return {...base,event:{id:'event-1'},captureAuthorization,note:'advisory'}},
  sync:async()=>{throw Error('not needed')},
 })
 const downloaded=await downloadRoster('staff-a','event-1',true)
 expect(downloaded.captureAuthorization).toEqual(captureAuthorization)
 expect(requestedDevice).toBe('scanner-a')
 expect((await readRoster('staff-a','event-1'))?.captureAuthorization).toEqual(captureAuthorization)
 await downloadRoster('staff-a','event-1',true)
 expect(registrations).toBe(1)
 expect(validCaptureAuthorization(captureAuthorization,'staff-b','event-1')).toBe(false)
 expect(validCaptureAuthorization(captureAuthorization,'staff-a','event-2')).toBe(false)
 expect(validCaptureAuthorization(captureAuthorization,'staff-a','event-1',Date.parse(expiresAt))).toBe(false)
 setOfflineTransport({roster:async()=>{throw Object.assign(Error('Revoked scanner'),{status:403})},registerScanner:async()=>{throw Error('must not re-register')},sync:async()=>{throw Error('not needed')}})
 await expect(downloadRoster('staff-a','event-1',true)).rejects.toThrow('Revoked scanner')
 expect(await readRoster('staff-a','event-1')).toBeNull()
 expect(await readScannerRegistration('staff-a','event-1')).toBe('scanner-a')
 await clearCheckinCache('staff-a')
 expect(await readScannerRegistration('staff-a','event-1')).toBe('scanner-a')
})
test('reconciliation preserves each original scanner ID and never retries revoked batches without it',async()=>{
 await enqueueOfflineScan('staff-a',{...scan(1),deviceSessionId:'revoked-device'})
 await enqueueOfflineScan('staff-a',{...scan(2),deviceSessionId:'active-device'})
 await enqueueOfflineScan('staff-a',scan(3))
 const requests:CheckinSyncRequest[]=[]
 setOfflineTransport({roster:async()=>{throw Error('not needed')},sync:async req=>{
  requests.push(req)
  if(req.deviceSessionId==='revoked-device')throw Object.assign(Error('Revoked scanner'),{status:403})
  return {synced:req.scans.length,results:req.scans.map(s=>({...admitted('synthetic'),clientScanId:s.clientScanId}))}
 }})
 expect((await syncOfflineQueue('staff-a')).synced).toBe(2)
 expect(requests.map(r=>r.deviceSessionId)).toEqual(['revoked-device','active-device',undefined])
 expect(await readQueue('staff-a')).toEqual([{...scan(1),deviceSessionId:'revoked-device'}])
})

test('native review recovery minimizes legacy rows and expires old outcomes without touching pending scans',async()=>{
 const now=new Date().toISOString(),old=new Date(Date.now()-REVIEW_RETENTION_MS-1000).toISOString()
 const key='ieventplux.checkin.v2.staff-a.report'
 setOfflineCheckinOwner('staff-a')
 try{
  const pending=scan(99)
  await enqueueOfflineScan('staff-a',pending)
  await storage.setItem(key,JSON.stringify({syncedAt:now,synced:2,retained:1,droppedAtCap:0,review:[
   {clientScanId:'recent',eventId:'event-1',result:'CONFLICT',syncedAt:now,payload:'PRIVATE-QR',holder:'PRIVATE-NAME',detail:'PRIVATE-TEXT'},
   {clientScanId:'expired',eventId:'event-1',result:'INVALID',syncedAt:old,payload:'OLD-PRIVATE-QR',holder:'OLD-PRIVATE-NAME',detail:'OLD-PRIVATE-TEXT'}
  ]}))
  const report=await readSyncReport('staff-a')
  expect(report?.review).toEqual([{clientScanId:'recent',eventId:'event-1',result:'CONFLICT',syncedAt:now}])
  expect(await storage.getItem(key)).not.toContain('PRIVATE')
  expect(await readQueue('staff-a')).toEqual([pending])
 }finally{setOfflineCheckinOwner(null)}
})
