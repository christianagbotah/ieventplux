import {expect,test} from 'bun:test'
import {parseCalendarDate,moveCalendarMonth,calendarDays} from './calendar-date'
test('date picker rejects invalid dates and respects leap years',()=>{
 expect(parseCalendarDate('2024-02-29')).toEqual({year:2024,month:2,day:29})
 for(const value of ['2025-02-29','2026-02-30','2026-13-01','2026-01-00','2026-1-01',''])expect(parseCalendarDate(value)).toBeNull()
 expect(calendarDays({year:2024,month:2}).filter(Boolean)).toHaveLength(29)
 expect(calendarDays({year:2026,month:2}).filter(Boolean)).toHaveLength(28)
})
test('calendar moves across years and clamps within configured bounds',()=>{
 expect(moveCalendarMonth({year:2026,month:12},1)).toEqual({year:2027,month:1})
 expect(moveCalendarMonth({year:2026,month:1},-1)).toEqual({year:2025,month:12})
 expect(moveCalendarMonth({year:2024,month:1},-12,2024,2100)).toEqual({year:2024,month:1})
 expect(moveCalendarMonth({year:2100,month:12},12,2024,2100)).toEqual({year:2100,month:12})
 expect(calendarDays({year:2026,month:12})).toHaveLength(42)
 expect(calendarDays({year:2026,month:12})[2]).toBe('2026-12-01')
})
