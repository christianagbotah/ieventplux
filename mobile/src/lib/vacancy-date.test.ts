import {test,expect} from 'bun:test'
import {vacancyDeadline} from './vacancy-date'
test('Ghana closing dates reject rollover, expired and out-of-range dates',()=>{
 const now=new Date('2026-11-30T08:00:00Z')
 expect(vacancyDeadline('2026-12-12',now)).toBe('2026-12-12T23:59:00.000Z')
 for(const v of ['2026-02-30','2026-11-29','2027-05-01','2026-12-1',''])expect(vacancyDeadline(v,now)).toBeNull()
})
