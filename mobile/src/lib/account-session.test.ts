import {test,expect} from 'bun:test'
import {sessionDeviceLabel,sessionSummary} from './account-session'
test('coarse labels never return raw user-agent or unknown device identifiers',()=>{
 expect(sessionDeviceLabel('Mozilla Windows Chrome/1 Edg/2')).toBe('Windows · Edge')
 expect(sessionDeviceLabel('Mozilla Android Chrome/1')).toBe('Android · Chrome')
 expect(sessionDeviceLabel('iPhone Safari/1')).toBe('iOS · Safari')
 expect(sessionDeviceLabel('unrecognized private metadata')).toBe('Unknown device')
 expect(sessionDeviceLabel(null)).toBe('Unknown device')
})
test('only reviewed session fields leave the server',()=>{
 const date=new Date('2026-12-01'),row={id:'session',userAgent:'Unknown',createdAt:date,lastSeenAt:date,expiresAt:date,tokenHash:'not returned',ip:'not returned'}
 const summary=sessionSummary(row,'session')
 expect(summary.current).toBe(true)
 expect(Object.keys(summary).sort()).toEqual(['device','current','createdAt','lastSeenAt','expiresAt'].sort())
 expect(sessionSummary(row,'other').current).toBe(false)
})
