/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { canJoinRoom, parseRoomKey } from './room-authorization'

describe('private realtime room authorization', () => {
  test('rejects malformed and attacker-chosen room names', () => {
    for (const value of ['', 'user:12', 'admins:someone', 'user:abc/defgh', 12, 'user:' + 'x'.repeat(100)]) {
      expect(parseRoomKey(value)).toBeNull()
    }
  })
  test('user notification rooms belong only to matching signed-in account', () => {
    const room = parseRoomKey('user:abcdefghijk')!
    expect(canJoinRoom(room, 'abcdefghijk')).toBe(true)
    expect(canJoinRoom(room, null)).toBe(false)
    expect(canJoinRoom(room, 'otheruser123')).toBe(false)
  })
  test('broadcast rooms reject anonymous and users without a pass', () => {
    const room = parseRoomKey('broadcast:broadcast123')!
    expect(canJoinRoom(room, null, {activePlayback:true})).toBe(false)
    expect(canJoinRoom(room, 'viewer123')).toBe(false)
    expect(canJoinRoom(room, 'viewer123', {activePlayback:true})).toBe(true)
    expect(canJoinRoom(room, 'organizer123', {orgMember:true})).toBe(true)
  })
  test('small group meeting rooms require active proof and never allow anonymous public visitors', () => {
    const room = parseRoomKey('meeting:meeting0001')!
    expect(room.kind).toBe('meeting')
    expect(canJoinRoom(room, null, { liveMeeting: true, orgMember: true })).toBe(false)
    expect(canJoinRoom(room, 'viewer123', { publicEvent: true })).toBe(false)
    expect(canJoinRoom(room, 'viewer123', { validTicket: true, liveMeeting: true })).toBe(true)
    expect(canJoinRoom(room, 'viewer123', { approvedRsvp: true, liveMeeting: true })).toBe(true)
    expect(canJoinRoom(room, 'host123', { orgMember: true, liveMeeting: true })).toBe(true)
    expect(canJoinRoom(room, 'host123', { orgMember: true, liveMeeting: false })).toBe(false)
  })
  test('event group chat remains private even before and after a video call', () => {
    const room = parseRoomKey('meeting-chat:meeting0001')!
    expect(room.kind).toBe('meeting-chat')
    expect(canJoinRoom(room, null, { meetingChat: true, orgMember: true })).toBe(false)
    expect(canJoinRoom(room, 'random123', { publicEvent: true, meetingChat: true })).toBe(false)
    expect(canJoinRoom(room, 'guest123', { approvedRsvp: true, meetingChat: true })).toBe(true)
    expect(canJoinRoom(room, 'guest123', { validTicket: true, meetingChat: true })).toBe(true)
    expect(canJoinRoom(room, 'host123', { orgMember: true, meetingChat: true })).toBe(true)
    expect(canJoinRoom(room, 'host123', { orgMember: true, liveMeeting: true, meetingChat: false })).toBe(false)
    expect(parseRoomKey('meeting-chat:bad/id')).toBeNull()
  })
  test('public event room supports visitors, invite-only room requires proof', () => {
    const room = parseRoomKey('event:event000123')!
    expect(canJoinRoom(room, null, {publicEvent:true})).toBe(true)
    expect(canJoinRoom(room, null, {publicEvent:false})).toBe(false)
    expect(canJoinRoom(room, 'attendee123', {approvedRsvp:true})).toBe(true)
    expect(canJoinRoom(room, 'attendee123', {validTicket:true})).toBe(true)
    expect(canJoinRoom(room, 'organizer123', {orgMember:true})).toBe(true)
  })
})

import {readFileSync} from 'node:fs'
test('broadcast join and periodic authorization share HTTP eligibility and require fresh playback',()=>{
 const s=readFileSync(new URL('./realtime-auth.ts',import.meta.url),'utf8')
 const branch=s.split("if (room.kind === 'broadcast')")[1]?.split('const event =')[0]??''
 expect(branch).toContain('requireReadableBroadcast(room.id,userId)')
 expect(branch).toContain('currentViewerAccess(row,userId)')
 expect(branch).toContain('liveOrReplay(row.status,row.recordingStatus)')
 expect(branch).toContain('lastHeartbeatAt:{gte:')
 expect(branch).not.toContain('acceptedOrgMember')
})
