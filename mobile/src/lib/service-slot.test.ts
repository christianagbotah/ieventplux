import {expect,test} from 'bun:test'
import {serviceSlot,appointmentStatus} from './service-slot'
const now=Date.parse('2026-12-01T00:00:00Z')
test('Ghana service times preserve exact valid wall time and duration',()=>{
 expect(serviceSlot('2026-12-01T00:30',15,now)).toBe('2026-12-01T00:30:00.000Z')
 expect(serviceSlot('2026-12-31T00:00',480,now)).toBe('2026-12-31T00:00:00.000Z')
 for(const slot of ['2026-12-01T00:29','2026-12-31T00:01','2026-12-01T24:00','2026-12-32T10:00','2026-12-02T10:00Z','2026-12-01T10:60','2026-11-31T10:00'])expect(serviceSlot(slot,60,now)).toBeNull()
 for(const duration of [0,16,481,NaN])expect(serviceSlot('2026-12-02T10:00',duration,now)).toBeNull()
})
test('appointment decisions require the exact server state',()=>{
 expect(appointmentStatus('CONFIRM')).toBe('CONFIRMED')
 expect(appointmentStatus('DECLINE')).toBe('DECLINED')
 expect(appointmentStatus('CANCEL')).toBe('CANCELLED')
 expect(appointmentStatus('OTHER')).toBeUndefined()
})
