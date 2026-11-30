import {expect,test} from 'bun:test'
import {supportsDarkSurface} from '../lib/appearance-policy'
import {readFileSync} from 'node:fs'
test('specialized workspaces opt in to shared appearance',()=>{
 for(const route of ["AwardsStudio", "EventProgramme", "SellerPaymentSettings", "SellerProduct", "VerifyEmail", "OrganizerProfileEditor", "EventManagement", "EventCompetitions", "EventNetwork", "EventCommunity", "EventEditor", "CreateOrganizer"])expect(supportsDarkSurface(route)).toBe(true)
 const editor=readFileSync(new URL('../screens/EventEditorScreen.tsx',import.meta.url),'utf8')
 expect(editor).toContain('<SelectField label={label} value={value} options={options} onChange={onChange}/>')
})
