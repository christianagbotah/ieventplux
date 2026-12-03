import {expect,test} from 'bun:test'
import {mayRequestStreamStop,mayProcessStreamStop,verifiedStreamStop} from './stream-stop-policy'
const row={accountId:'a'.repeat(32),operationId:'operation',inputId:'b'.repeat(32),state:'DISABLED',stopRequestedAt:new Date(1),updatedAt:new Date(1),broadcast:{event:{org:{ownerId:'current-owner'}}}}
test('current owner can request stop even before unknown input is reconciled',()=>{
 expect(mayRequestStreamStop(row,'current-owner')).toBe(true)
 expect(mayRequestStreamStop({...row,state:'UNKNOWN',inputId:null},'current-owner')).toBe(true)
 expect(mayRequestStreamStop(row,'old-owner')).toBe(false)
 expect(mayRequestStreamStop(null,'current-owner')).toBe(false)
})
test('processor requires durable pending intent, bound identity and server account',()=>{
 expect(mayProcessStreamStop(row,row.accountId,row.accountId)).toBe(true)
 for(const changed of [{...row,stopRequestedAt:null},{...row,state:'UNKNOWN',inputId:null},{...row,state:'STOPPED'},{...row,accountId:'foreign'}])expect(mayProcessStreamStop(changed,row.accountId,row.accountId)).toBe(false)
 expect(mayProcessStreamStop(row,row.accountId,undefined)).toBe(false)
 expect(mayProcessStreamStop(row,row.accountId,'foreign')).toBe(false)
})
test('disabled but still connected, unknown, enabled or mismatched is not stopped',()=>{
 const evidence={inputId:row.inputId,enabled:false,status:'NOT_CONNECTED'}
 expect(verifiedStreamStop(row.inputId,evidence)).toBe(true)
 for(const changed of [{...evidence,enabled:true},{...evidence,status:'CONNECTED'},{...evidence,status:'UNKNOWN'},{...evidence,inputId:'foreign'}])expect(verifiedStreamStop(row.inputId,changed)).toBe(false)
})
