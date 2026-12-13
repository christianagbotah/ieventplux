import {describe,expect,test} from 'bun:test'
import {privateReplayPreflight} from './private-replay-preflight'

const valid={
 CF_STREAM_ACCOUNT_ID:'a'.repeat(32),
 CF_STREAM_API_TOKEN:'fictional-test-token-123456789',
 CF_STREAM_PLAYER_HOST:'customer-abc123.cloudflarestream.com',
 IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'yes',
 IEVENTPLUX_STREAM_REPLAY_CERTIFICATION_ENABLED:'yes',
 IEVENTPLUX_STREAM_REPLAY_PLAYER_CERTIFICATION_ENABLED:'yes',
 IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES:'2',
}

describe('private replay staging preflight',()=>{
 test('distinguishes missing setup from a configuration pass and never certifies provider behavior',()=>{
  const empty=privateReplayPreflight({})
  expect(empty.configuration).toBe('BLOCKED')
  expect(empty.blockers).toHaveLength(7)
  const pass=privateReplayPreflight(valid)
  expect(pass.configuration).toBe('COMPLETE')
  expect(pass.blockers).toEqual([])
  expect(pass.providerPlayback).toBe('NOT_TESTED')
  expect(pass.publicRelease).toBe('NOT_AUTHORIZED')
  expect(JSON.stringify(pass)).not.toContain(valid.CF_STREAM_API_TOKEN)
  expect(JSON.stringify(pass)).not.toContain(valid.CF_STREAM_ACCOUNT_ID)
  expect(JSON.stringify(pass)).not.toContain(valid.CF_STREAM_PLAYER_HOST)
 })
 test('rejects noncanonical host, disabled gate, invalid credential and insufficient reservation',()=>{
  const blocked=privateReplayPreflight({...valid,CF_STREAM_API_TOKEN:'invalid',
   CF_STREAM_PLAYER_HOST:'https://customer-abc123.cloudflarestream.com',
   IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES:'1',
   IEVENTPLUX_STREAM_REPLAY_PLAYER_CERTIFICATION_ENABLED:'no'})
  expect(blocked.configuration).toBe('BLOCKED')
  expect(blocked.blockers).toEqual([
   'CF_STREAM_API_TOKEN:invalid','CF_STREAM_PLAYER_HOST:invalid',
   'IEVENTPLUX_STREAM_REPLAY_PLAYER_CERTIFICATION_ENABLED:off',
   'IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES:invalid',
  ])
  expect(JSON.stringify(blocked)).not.toContain('https://')
 })
 test('retains the server issuance ceiling and refuses invalid number formats',()=>{
  for(const budget of ['0','01','2.0','-2',' 2','2147483648','99999999999']){
   expect(privateReplayPreflight({...valid,IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES:budget}).configuration).toBe('BLOCKED')
  }
  expect(privateReplayPreflight({...valid,IEVENTPLUX_STREAM_REPLAY_MAX_VIEWER_MINUTES:'2147483647'}).configuration).toBe('COMPLETE')
 })
})
