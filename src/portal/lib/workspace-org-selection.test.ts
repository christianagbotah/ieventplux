import {expect,test} from 'bun:test'
import {selectWorkspaceOrg,organizerSectionRoute} from './workspace-org-selection'
const memberships=[{orgId:'a'},{orgId:'b'}]
test('requested org overrides old active org but unauthorized or empty requested org never falls back',()=>{
 expect(selectWorkspaceOrg(memberships,'a','b')?.orgId).toBe('b')
 expect(selectWorkspaceOrg(memberships,'a','missing')).toBeNull()
 expect(selectWorkspaceOrg(memberships,'a','')).toBeNull()
 expect(selectWorkspaceOrg(memberships,'b',null)?.orgId).toBe('b')
 expect(selectWorkspaceOrg(memberships,'missing',null)?.orgId).toBe('a')
 expect(selectWorkspaceOrg([],'missing',null)).toBeNull()
})

test('workspace shortcuts preserve the exact organization and protect tab parameters',()=>{
 const url=new URL(organizerSectionRoute('org a&b','events',{new:'1',orgId:'wrong',tab:'wrong'}),'https://qa.invalid')
 expect(url.pathname).toBe('/organizer')
 expect(url.searchParams.get('orgId')).toBe('org a&b')
 expect(url.searchParams.get('tab')).toBe('events')
 expect(url.searchParams.get('new')).toBe('1')
})
