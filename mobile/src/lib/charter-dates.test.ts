import {expect,test} from 'bun:test'
import {charterDates} from './charter-dates'
const now=Date.parse('2026-12-01T00:00:00Z')
test('charter dates preserve Ghana wall time and exact valid bounds',()=>{
 expect(charterDates('2026-12-01 01:00','',now)).toEqual({departureAt:'2026-12-01T01:00:00.000Z',returnAt:null})
 expect(charterDates('2026-12-01T01:00','2026-12-31T01:00',now)?.returnAt).toBe('2026-12-31T01:00:00.000Z')
 for(const start of ['2026-12-01 00:59','2027-12-02 01:00','2026-11-31 12:00','2026-12-01 24:00','2026-12-01T01:00Z'])expect(charterDates(start,'',now)).toBeNull()
 for(const end of ['2026-12-01T01:00','2026-12-01T00:30','2026-12-31T01:01','invalid'])expect(charterDates('2026-12-01T01:00',end,now)).toBeNull()
})
