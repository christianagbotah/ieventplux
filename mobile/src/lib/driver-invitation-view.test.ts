import {expect,test} from 'bun:test'
import {validDriverInvitation} from './driver-invitation-view'
const now=Date.parse('2026-12-01T00:00:00Z')
const fixture={token:'A'.repeat(32),item:{id:'synthetic',state:'INVITED',expiresAt:'2026-12-01T00:30:00Z'},dispatchEnabled:false,certificationEnabled:false}
test('display only complete unexpired one-time private invitation responses',()=>{
 expect(validDriverInvitation(fixture,now)).toBe(true)
 for(const p of [{token:'bad'},{item:{...fixture.item,state:'ENDED'}},{item:{...fixture.item,expiresAt:'2026-12-01T00:00:00Z'}},{item:{...fixture.item,expiresAt:'2026-12-02T00:00:00Z'}},{dispatchEnabled:true},{certificationEnabled:true}])expect(validDriverInvitation({...fixture,...p},now)).toBe(false)
 expect(validDriverInvitation(null,now)).toBe(false)
})
