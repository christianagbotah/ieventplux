import { describe, expect, test } from 'bun:test'
import { acknowledgedScanIds, isAlreadyPending, MAX_PENDING_SCANS, offlineScanScope, scanKey, validatePendingScan } from './checkin-offline-storage'

describe('Durable offline check-in policy', () => {
  const scan = { eventId: 'ev-1', payload: 'IEVX1.fake.test', clientScanId: 'web-abcd', at: '2026-11-20T12:30:00.000Z' }
  test('isolates queued data between staff accounts and organizations', () => {
    expect(offlineScanScope('user-1','org-1')).not.toBe(offlineScanScope('user-2','org-1'))
    expect(offlineScanScope('user-1','org-1')).not.toBe(offlineScanScope('user-1','org-2'))
    expect(scanKey(offlineScanScope('user-1','org-1'), scan.clientScanId)).toContain('web-abcd')
  })
  test('camera cannot enqueue the same unresolved ticket twice for one event', () => {
    expect(isAlreadyPending([scan], scan.eventId, '  IEVX1.fake.test ')).toBe(true)
    expect(isAlreadyPending([scan], scan.eventId, 'IEVX1.FAKE.test')).toBe(false)
    expect(isAlreadyPending([{...scan,payload:'TKT-ABC'}],scan.eventId,' tkt-abc ')).toBe(true)
    expect(isAlreadyPending([scan], 'other-event', scan.payload)).toBe(false)
    expect(isAlreadyPending([scan], scan.eventId, 'another-ticket')).toBe(false)
  })
  test('rejects unbounded codes, missing context and bad timestamps', () => {
    expect(() => validatePendingScan(scan)).not.toThrow()
    expect(() => validatePendingScan({ ...scan, eventId: '../other' })).toThrow()
    expect(() => validatePendingScan({ ...scan, payload: 'a'.repeat(2049) })).toThrow()
    expect(() => validatePendingScan({ ...scan, at: 'invalid' })).toThrow()
    expect(MAX_PENDING_SCANS).toBe(500)
  })
  test('only removes exactly acknowledged batch entries, retaining later entries', () => {
    expect(acknowledgedScanIds([scan, { ...scan, clientScanId: 'web-2' }], 1, [{ result: 'ADMITTED',clientScanId:'web-abcd' }])).toEqual(['web-abcd'])
  })
  test('keeps queue intact for malformed, partial or nonauthoritative responses', () => {
    const batch = [scan]
    expect(() => acknowledgedScanIds(batch, 2, [{ result: 'ADMITTED',clientScanId:'web-abcd' }])).toThrow()
    expect(() => acknowledgedScanIds(batch, 1, [])).toThrow()
    expect(() => acknowledgedScanIds(batch, 1, [{ result: 'ERROR' }])).toThrow()
    expect(() => acknowledgedScanIds(batch, -1, [])).toThrow()
    expect(() => acknowledgedScanIds(batch,1,[{result:'ADMITTED',clientScanId:'other'}])).toThrow()
    expect(() => acknowledgedScanIds(batch,1,[{result:'ADMITTED'}])).toThrow()
  })
  test('does not imply offline scans are admitted before server confirmation', () => {
    expect(acknowledgedScanIds([scan], 1, [{ result: 'CONFLICT',clientScanId:'web-abcd' }])).toEqual(['web-abcd'])
  })
})

import {createOfflineScanKey,openScanCredential,pendingCredentialFresh,sealScanCredential,MAX_PENDING_AGE_MS} from './checkin-offline-crypto'
test('protected scan ciphertext authenticates its exact account, event, id and timestamp',async()=>{
 const scan={eventId:'event',clientScanId:'web-123',at:new Date().toISOString()}
 const key=await createOfflineScanKey(),scope=offlineScanScope('owner','org')
 expect(key.extractable).toBe(false)
 const sealed=await sealScanCredential(key,scope,'key-1',scan,'IEVX1.Synthetic.Credential')
 expect(await openScanCredential(key,scope,'key-1',scan,sealed)).toBe('IEVX1.Synthetic.Credential')
 expect(new TextDecoder().decode(sealed.ciphertext)).not.toContain('Synthetic')
 const another=await sealScanCredential(key,scope,'key-1',scan,'IEVX1.Synthetic.Credential')
 expect(Array.from(sealed.iv)).not.toEqual(Array.from(another.iv))
 for(const changed of [{...scan,eventId:'other'},{...scan,clientScanId:'other'},{...scan,at:'2026-12-14T00:00:00.000Z'}]){
  await expect(openScanCredential(key,scope,'key-1',changed,sealed)).rejects.toThrow()
 }
 await expect(openScanCredential(key,offlineScanScope('other','org'),'key-1',scan,sealed)).rejects.toThrow()
 await expect(openScanCredential(key,scope,'key-2',scan,sealed)).rejects.toThrow()
 const altered=sealed.ciphertext.slice(0);new Uint8Array(altered)[0]^=1
 await expect(openScanCredential(key,scope,'key-1',scan,{...sealed,ciphertext:altered})).rejects.toThrow()
})
test('queue credentials expire after 72 hours and reject fabricated future timestamps',()=>{
 const now=Date.parse('2026-12-15T10:30:00.000Z')
 expect(pendingCredentialFresh(new Date(now-MAX_PENDING_AGE_MS).toISOString(),now)).toBe(true)
 expect(pendingCredentialFresh(new Date(now-MAX_PENDING_AGE_MS-1).toISOString(),now)).toBe(false)
 expect(pendingCredentialFresh(new Date(now+5*60*1000+1).toISOString(),now)).toBe(false)
 expect(pendingCredentialFresh('invalid',now)).toBe(false)
})
