import {describe,expect,it} from 'bun:test'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import {ticketFilterYears,ticketFilterMonths} from './ticket-lifecycle'
import {charterPickerLimits} from './charter-dates'
import {pickerParts,pickerValue,inDateRange} from './temporal-picker'

describe('pickable temporal fields',()=>{
 it('preserves date and minute precision without a device timezone conversion',()=>{
  const value='2027-03-28 08:07'
  expect(pickerParts('datetime',value)).toEqual({date:'2027-03-28',time:'08:07'})
  expect(pickerValue('datetime','2027-03-28','08:07')).toBe(value)
  expect(pickerParts('datetime','2027-03-28T23:59')).toEqual({date:'2027-03-28',time:'23:59'})
 })
 it('rejects partial, impossible and out-of-range choices',()=>{
  expect(pickerValue('datetime','2027-02-29','08:00')).toBeNull()
  expect(pickerValue('datetime','2027-03-28','')).toBeNull()
  expect(pickerValue('time','','24:00')).toBeNull()
  expect(pickerValue('time','','00:00')).toBe('00:00')
  expect(inDateRange('2027-03-28','2027-03-28','2027-05-01')).toBe(true)
  expect(inDateRange('2027-03-27','2027-03-28','2027-05-01')).toBe(false)
  expect(inDateRange('2027-05-02','2027-03-28','2027-05-01')).toBe(false)
 })
 it('offers only the booking window and a strictly later return in Ghana time',()=>{
  const limits=charterPickerLimits('2027-01-01 18:00',Date.parse('2026-12-30T23:15:31.000Z'))
  expect(limits).toEqual({departure:{min:'2026-12-31T00:16',max:'2027-12-30T23:15'},returnAt:{min:'2027-01-01T18:01',max:'2027-01-31T18:00'}})
 })
 it('retains all accepted ticket year and month options',()=>{
  expect(new Set(ticketFilterYears.map(y=>y.value)).size).toBe(300)
  expect(ticketFilterYears.some(y=>y.value==='1900')).toBe(true)
  expect(ticketFilterYears.some(y=>y.value==='2199')).toBe(true)
  expect(ticketFilterMonths.map(m=>m.value)).toEqual(['01','02','03','04','05','06','07','08','09','10','11','12'])
 })
 it('uses shared pickers rather than typed dates and times in scheduling forms',()=>{
  const screen=(path:string)=>readFileSync(fileURLToPath(new URL(path,import.meta.url)),'utf8')
  expect(screen('../screens/TransportCharterPlannerScreen.tsx').match(/<DateTimeField\b/g)).toHaveLength(2)
  for(const path of ['../components/ServiceAppointments.tsx','../components/TransportRoutePanel.tsx','../screens/PersonalMeetingsScreen.tsx','../screens/AwardsStudioScreen.tsx','../screens/EventProgrammeScreen.tsx','../screens/EventEditorScreen.tsx']){
   expect(screen(path)).toContain('<TimeField')
  }
  expect(screen('../screens/AwardsStudioScreen.tsx')).toContain('<DateField')
  expect(screen('../screens/EventProgrammeScreen.tsx')).toContain('<DateField')
 })
})
