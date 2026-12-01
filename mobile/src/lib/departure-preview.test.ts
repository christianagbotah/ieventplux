import {expect,test} from 'bun:test'
import {departurePreview} from './departure-preview'
const now=new Date('2026-12-01T00:00:00Z'),route={id:'r1',state:'DRAFT',departureMinute:360,operatingDays:[2],estimatedMinutes:120},vehicle={id:'v1',state:'DRAFT',passengerSeats:20}
test('operator preview uses the same Ghana schedule and capacity policy as the server',()=>{
 expect(departurePreview('2026-12-01','12',route,vehicle,now).slot?.departureAt.toISOString()).toBe('2026-12-01T06:00:00.000Z')
 for(const [date,seats] of [['2026-12-02','12'],['2026-11-31','12'],['2026-12-01','21'],['2026-12-01','1.5']])expect(departurePreview(date!,seats!,route,vehicle,now).slot).toBeNull()
 expect(departurePreview('2026-12-01','12',{...route,departureMinute:29},vehicle,now).slot).toBeNull()
})
