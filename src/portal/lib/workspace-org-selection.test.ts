import {expect,test} from 'bun:test'
import {selectWorkspaceOrg} from './workspace-org-selection'
const memberships=[{orgId:'a'},{orgId:'b'}]
test('requested org overrides old active org but unauthorized or empty requested org never falls back',()=>{
 expect(selectWorkspaceOrg(memberships,'a','b')?.orgId).toBe('b')
 expect(selectWorkspaceOrg(memberships,'a','missing')).toBeNull()
 expect(selectWorkspaceOrg(memberships,'a','')).toBeNull()
 expect(selectWorkspaceOrg(memberships,'b',null)?.orgId).toBe('b')
 expect(selectWorkspaceOrg(memberships,'missing',null)?.orgId).toBe('a')
 expect(selectWorkspaceOrg([],'missing',null)).toBeNull()
})
