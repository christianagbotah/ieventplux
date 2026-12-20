import { describe, expect, test } from 'bun:test'
import { isSameScanContext, isSameScanCredential, validClientScanId, validCaptureTime } from './checkin-idempotency'

const before = { eventId: 'e1', scannerId: 'staff-1', ticketId: 'ticket-1' }
const ticket = { id: 'ticket-1', code: 'TKT-123' }
describe('Check-in anti-replay and access policy', () => {
  test('same scan ID from another event or staff cannot disclose the original ticket', () => {
    expect(isSameScanContext(before, { eventId: 'e1', scannerId: 'staff-1' })).toBe(true)
    expect(isSameScanContext(before, { eventId: 'e2', scannerId: 'staff-1' })).toBe(false)
    expect(isSameScanContext(before, { eventId: 'e1', scannerId: 'staff-2' })).toBe(false)
  })
  test('same request may safely return the original result only for the same credential', () => {
    expect(isSameScanCredential(' tkt-123 ', ticket, () => false)).toBe(true)
    expect(isSameScanCredential('TKT-DIFFERENT', ticket, () => true)).toBe(false)
    expect(isSameScanCredential('IEVX1.ticket-1.aaaaaaaaaaaaaaaaaaaaaaaa', ticket, () => true)).toBe(true)
    expect(isSameScanCredential('IEVX1.ticket-1.aaaaaaaaaaaaaaaaaaaaaaaa', ticket, () => false)).toBe(false)
    expect(isSameScanCredential('IEVX1.ticket-2.aaaaaaaaaaaaaaaaaaaaaaaa', ticket, () => true)).toBe(false)
    expect(isSameScanCredential('IEVX1.ticket-1.invalid', ticket, () => true)).toBe(false)
  })
  test('stable random client identifiers are bounded and safe', () => {
    expect(validClientScanId('web-c6af4a4d-e8c0-4eca-85af-62a407dbcd22')).toBe(true)
    expect(validClientScanId('12345678-1234-4abc-1234-123456789abc}:1763640000000:abcdef01')).toBe(true)
    expect(validClientScanId('12345678-1234-4abc-1234-123456789abc:1763640000000:abcdef01')).toBe(true)
    expect(validClientScanId('')).toBe(false)
    expect(validClientScanId('../another')).toBe(false)
    expect(validClientScanId('a'.repeat(129))).toBe(false)
  })
  test('malformed or future offline times cannot crash database writes', () => {
    expect(validCaptureTime(undefined)).toBe(true)
    expect(validCaptureTime('2026-11-20T08:00:00.000Z')).toBe(true)
    expect(validCaptureTime('not-a-time')).toBe(false)
    expect(validCaptureTime(new Date(Date.now() + 3600000).toISOString())).toBe(false)
  })
})

import {createProofRoster,rosterFingerprint,MAX_PROOF_ROSTER,PROOF_ROSTER_TTL_MS} from '../checkin-roster-proof'
test('advisory roster contains exact salted credential proofs, not ticket IDs or bearer credentials',()=>{
 const now=Date.now(),tickets=[{id:'ticket-a',code:'TKT-1234567890ABCD',status:'VALID'},{id:'ticket-b',code:'LEGACY',status:'REVOKED'}]
 const sign=(id:string)=>'IEVX1.'+id+'.'+'a'.repeat(24)
 const roster=createProofRoster('event-a',tickets,sign,now)
 expect(roster.count).toBe(2)
 expect(Date.parse(roster.expiresAt)).toBe(now+PROOF_ROSTER_TTL_MS)
 expect(roster.tickets[0]).toEqual({qrDigest:rosterFingerprint('event-a',roster.salt,sign('ticket-a')),codeDigest:rosterFingerprint('event-a',roster.salt,tickets[0].code),status:'VALID'})
 expect(roster.tickets[1].status).toBe('NOT_VALID')
 expect(roster.tickets[1].codeDigest).toBeNull()
 expect(JSON.stringify(roster)).not.toContain('ticket-a')
 expect(JSON.stringify(roster)).not.toContain(tickets[0].code)
 expect(rosterFingerprint('event-b',roster.salt,sign('ticket-a'))).not.toBe(roster.tickets[0].qrDigest)
 expect(rosterFingerprint('event-a',roster.salt,'IEVX1.ticket-a.'+'b'.repeat(24))).not.toBe(roster.tickets[0].qrDigest)
 expect(createProofRoster('event-a',tickets,sign,now).salt).not.toBe(roster.salt)
 expect(()=>createProofRoster('event-a',Array(MAX_PROOF_ROSTER+1).fill(tickets[0]),sign)).toThrow()
})

test('bound scan replay requires original scanner session; historical unbound rows remain compatible',()=>{
 const bound={...before,deviceSessionId:'scanner-a'}
 expect(isSameScanContext(bound,{eventId:'e1',scannerId:'staff-1',deviceSessionId:'scanner-a'})).toBe(true)
 expect(isSameScanContext(bound,{eventId:'e1',scannerId:'staff-1',deviceSessionId:'scanner-b'})).toBe(false)
 expect(isSameScanContext(bound,{eventId:'e1',scannerId:'staff-1'})).toBe(false)
 expect(isSameScanContext(bound,{eventId:'e1',scannerId:'staff-1',deviceSessionId:null})).toBe(false)
 expect(isSameScanContext(before,{eventId:'e1',scannerId:'staff-1',deviceSessionId:'scanner-a'})).toBe(true)
})

test('advisory offline roster can never outlive the event end',()=>{
 const now=Date.now(),end=now+60000
 expect(Date.parse(createProofRoster('event',[],()=>'',now,end).expiresAt)).toBe(end)
})
