import {expect,test} from 'bun:test'
import {privateReplayUrls,validReplayPlayerGrant} from './private-replay-player'
const now=Date.parse('2026-12-13T12:00:00Z')
const urls=privateReplayUrls('customer-fixture123.cloudflarestream.com','fixture.payload.signature')
const valid={delivery:'PRIVATE_CERTIFICATION',expiresAt:new Date(now+60000).toISOString(),...urls}
test('exact signed HLS and iframe origin, same token and bounded expiry',()=>{
 expect(validReplayPlayerGrant(valid,now)).toBe(true)
 for(const value of [null,{}, {...valid,delivery:'SYNTHETIC'}, {...valid,expiresAt:new Date(now).toISOString()}, {...valid,expiresAt:new Date(now+120001).toISOString()}, {...valid,hlsUrl:valid.hlsUrl.replace('payload','foreign')}, {...valid,iframeUrl:valid.iframeUrl+'?extra=true'}, {...valid,iframeUrl:valid.iframeUrl.replace('https:','http:')}, {...valid,iframeUrl:valid.iframeUrl.replace('cloudflarestream.com','cloudflarestream.com.evil.invalid')}, {...valid,iframeUrl:valid.iframeUrl.replace('https://','https://user@')}])expect(validReplayPlayerGrant(value,now)).toBe(false)
})
test('untrusted host, path or token never constructs a playback URL',()=>{
 for(const host of ['evil.invalid','customer-fixture123.cloudflarestream.com.evil.invalid','customer-fixture123.cloudflarestream.com:443','customer-fixture123.cloudflarestream.com/path'])expect(()=>privateReplayUrls(host,'fixture.payload.signature')).toThrow()
 for(const token of ['raw-video-uid','fixture/payload/signature','fixture.payload.signature?x=1','fixture.payload.signature#fragment'])expect(()=>privateReplayUrls('customer-fixture123.cloudflarestream.com',token)).toThrow()
})
