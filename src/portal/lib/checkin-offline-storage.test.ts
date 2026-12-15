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

import {validateProofRoster,rosterFromResponse,verifyWebRoster,advisoryMessage} from './checkin-roster-proof'
test('browser advisory roster matches the exact credential, never just a ticket ID',async()=>{
 const eventId='event-a',salt='0123456789abcdef0123456789abcdef',qr='IEVX1.synthetic.'+'a'.repeat(24),code='TKT-1234567890ABCD'
 const fingerprint=async(raw:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['ieventplux-roster-proof-v1',eventId,salt,raw])))),x=>x.toString(16).padStart(2,'0')).join('')
 const now=Date.now()
 const result=rosterFromResponse({event:{id:eventId},format:'proof-v1',salt,rosterVersion:'proof-'+salt,expiresAt:new Date(now+3600000).toISOString(),count:1,tickets:[{qrDigest:await fingerprint(qr),codeDigest:await fingerprint(code),status:'VALID',holderName:'Synthetic hidden field',code}]},eventId,now)
 expect(JSON.stringify(result)).not.toContain('Synthetic hidden field')
 expect(JSON.stringify(result)).not.toContain(code)
 expect(await verifyWebRoster(result,eventId,qr)).toBe('ROSTER_MATCH')
 expect(await verifyWebRoster(result,eventId,code.toLowerCase())).toBe('ROSTER_MATCH')
 expect(await verifyWebRoster(result,eventId,'IEVX1.synthetic.'+'b'.repeat(24))).toBe('NOT_ON_ROSTER')
 expect(await verifyWebRoster(result,'other-event',qr)).toBe('NO_ROSTER')
 expect(await verifyWebRoster({...result,expiresAt:new Date(now-1).toISOString()},eventId,qr)).toBe('NO_ROSTER')
 expect(await verifyWebRoster({...result,tickets:[{...result.tickets[0],status:'NOT_VALID'}]},eventId,qr)).toBe('ROSTER_NOT_VALID')
 expect(advisoryMessage('ROSTER_MATCH')).toContain('Pending server verification')
 expect(()=>validateProofRoster({...result,count:2},eventId)).toThrow()
 expect(()=>validateProofRoster({...result,expiresAt:new Date(now+25*3600000).toISOString()},eventId)).toThrow()
})

import {nextDeviceScanBatch} from './checkin-offline-storage'
test('browser batches use the recorded scanner, never a replacement selected after capture',()=>{
 const common={eventId:'event-a',payload:'TKT-SYNTHETIC',at:new Date().toISOString()}
 const rows=[{...common,clientScanId:'a',deviceSessionId:'original'},{...common,clientScanId:'b',deviceSessionId:'other'},{...common,clientScanId:'c',deviceSessionId:null},{...common,clientScanId:'d'},{...common,eventId:'event-b',clientScanId:'e',deviceSessionId:'original'}]
 expect(nextDeviceScanBatch(rows,'event-a','replacement')).toEqual({deviceSessionId:'original',batch:[rows[0]]})
 expect(nextDeviceScanBatch(rows.slice(1),'event-a','replacement')).toEqual({deviceSessionId:'other',batch:[rows[1]]})
 expect(nextDeviceScanBatch(rows.slice(2),'event-a','replacement')).toEqual({deviceSessionId:null,batch:[rows[2]]})
 expect(nextDeviceScanBatch(rows.slice(3),'event-a','replacement')).toEqual({deviceSessionId:'replacement',batch:[rows[3]]})
})
test('new encrypted scan records bind explicit device or null; legacy ciphertext remains readable',async()=>{
 const scan={eventId:'event-a',clientScanId:'scan-a',at:new Date().toISOString()}
 const key=await createOfflineScanKey(),scope=offlineScanScope('staff','org')
 for(const binding of [{...scan,deviceSessionId:'original'},{...scan,deviceSessionId:null}]){
  const sealed=await sealScanCredential(key,scope,'key-1',binding,'TKT-SYNTHETIC')
  expect(await openScanCredential(key,scope,'key-1',binding,sealed)).toBe('TKT-SYNTHETIC')
  await expect(openScanCredential(key,scope,'key-1',{...scan,deviceSessionId:'replacement'},sealed)).rejects.toThrow()
  await expect(openScanCredential(key,scope,'key-1',scan,sealed)).rejects.toThrow()
 }
 const legacy=await sealScanCredential(key,scope,'key-1',scan,'TKT-LEGACY')
 expect(await openScanCredential(key,scope,'key-1',scan,legacy)).toBe('TKT-LEGACY')
})

import {projectScanReviews} from './checkin-offline-storage'
test('browser exception history retains only bounded server outcome metadata',()=>{
 const at=new Date().toISOString(),batch=[{eventId:'event-a',clientScanId:'a',payload:'PRIVATE-QR',at},{eventId:'event-a',clientScanId:'b',payload:'PRIVATE-QR-2',at}]
 const results=[{clientScanId:'a',result:'CONFLICT',detail:'PRIVATE-NAME',ticket:{holderName:'PRIVATE-NAME'}},{clientScanId:'b',result:'ADMITTED'}]
 expect(projectScanReviews(batch,2,results)).toEqual([{eventId:'event-a',clientScanId:'a',at,reconciledAt:expect.any(String),result:'CONFLICT'}])
 expect(JSON.stringify(projectScanReviews(batch,2,results))).not.toContain('PRIVATE')
 expect(()=>projectScanReviews(batch,2,results.slice(0,1))).toThrow()
 expect(()=>projectScanReviews(batch,1,[{clientScanId:'wrong',result:'INVALID'}])).toThrow()
 expect(projectScanReviews(batch,0,[])).toEqual([])
})
