import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../views/OrganizerWorkspace.tsx',import.meta.url),'utf8')
test('organizer finance does not advertise platform custody or offer a withdrawal action',()=>{
 for(const forbidden of ['payout-request','payoutForm','Available payout','Payout MoMo number','Payout recipient name'])expect(source).not.toContain(forbidden)
 expect(source).toContain('Provider-managed settlement only')
 expect(source).toContain('Historical payouts')
 expect(source).toContain('directly into your verified settlement account')
 expect(source).toContain('/refund-approve')
 expect(source).toContain('/refund-request')
})

test('finance admin has historical payout records but no payout mutation actions',()=>{
 const admin=readFileSync(new URL('../views/AdminConsole.tsx',import.meta.url),'utf8')
 const section=admin.slice(admin.indexOf('function Payouts()'),admin.indexOf('function FeesPlans()'))
 expect(section).toContain('Read-only historical record')
 expect(section).toContain('Historical simulation')
 expect(section).not.toContain('api.post')
 expect(section).not.toContain('Check submission readiness')
 expect(section).not.toContain('Record simulator success')
})
