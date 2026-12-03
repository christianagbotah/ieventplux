import {expect,test} from 'bun:test'
import {mayRevealDisabledIngest,unchangedOwnerClaim,type OwnerClaim} from './stream-owner-policy'
const row:OwnerClaim={ownerId:'owner',accountId:'account',inputId:'input',operationId:'operation',state:'DISABLED',updatedAt:new Date(0),stopRequestedAt:null,broadcast:{status:'SCHEDULED',event:{status:'PUBLISHED',deletedAt:null,org:{ownerId:'owner',status:'ACTIVE',deletedAt:null}}}}
test('explicit reveal requires current owner, exact account, disabled claim and stable read',()=>{
 expect(mayRevealDisabledIngest(row,'owner','account')).toBe(true)
 expect(mayRevealDisabledIngest(row,'other','account')).toBe(false)
 expect(mayRevealDisabledIngest(row,'owner','foreign')).toBe(false)
 for(const changed of [{...row,state:'UNKNOWN'},{...row,stopRequestedAt:new Date(1)},{...row,inputId:null},{...row,broadcast:{...row.broadcast,event:{...row.broadcast.event,org:{...row.broadcast.event.org,ownerId:'new'}}}}])expect(mayRevealDisabledIngest(changed,'owner','account')).toBe(false)
 expect(unchangedOwnerClaim(row,row,'owner','account')).toBe(true)
 expect(unchangedOwnerClaim(row,{...row,updatedAt:new Date(1)},'owner','account')).toBe(false)
 expect(unchangedOwnerClaim(row,{...row,inputId:'other'},'owner','account')).toBe(false)
})
