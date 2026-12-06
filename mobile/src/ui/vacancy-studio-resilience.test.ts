import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const web=readFileSync(new URL('../../../src/portal/views/Jobs.tsx',import.meta.url),'utf8').split('export function JobStudio')[1]?.split('function VacancyReport')[0] ?? ''
const native=readFileSync(new URL('../screens/JobStudioScreen.tsx',import.meta.url),'utf8')
test('vacancy studios distinguish failed reads from empty submissions and gate actions',()=>{
 for(const source of [web,native]){
  expect(source).toContain('Submissions are unavailable until refreshed.')
  expect(source).toContain('Refresh submissions')
  expect(source).toContain('loading||readFailed')
  expect(source).toContain('setReadFailed(true)')
  expect(source).toContain('Vacancy studio')
 }
 expect(web).toContain('usePortal.getState().user?.id!==actorId')
 expect(native).toContain('key={user.id}')
})
