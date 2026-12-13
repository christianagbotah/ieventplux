import {expect,test} from 'bun:test'
import {mayRequestStreamStop,mayProcessStreamStop,verifiedStreamStop,mayReconcilePendingStop,configuredStopWorker,streamStopRetryDue,STREAM_STOP_RETRY_MS,STREAM_STOP_BATCH,studioStopProjection,certificationStopDue} from './stream-stop-policy'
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

test('stop worker requires explicit independent opt-in and exact lowercase configured account',()=>{
 const settings={CF_STREAM_ACCOUNT_ID:row.accountId,CF_STREAM_API_TOKEN:'x'.repeat(24),IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_STOP_WORKER_ENABLED:'yes'}
 expect(configuredStopWorker(settings)?.accountId).toBe(row.accountId)
 for(const changed of [{...settings,IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'no'},{...settings,IEVENTPLUX_STREAM_STOP_WORKER_ENABLED:undefined},{...settings,CF_STREAM_ACCOUNT_ID:'A'.repeat(32)},{...settings,CF_STREAM_API_TOKEN:'short'}])expect(configuredStopWorker(changed)).toBeNull()
 expect(STREAM_STOP_BATCH).toBe(2)
})
test('retry requires exact bound pending claim and durable cooldown',()=>{
 const now=new Date(STREAM_STOP_RETRY_MS+1)
 expect(streamStopRetryDue(row,row.accountId,now)).toBe(true)
 expect(streamStopRetryDue({...row,updatedAt:new Date(2)},row.accountId,now)).toBe(false)
 expect(streamStopRetryDue({...row,inputId:null},row.accountId,now)).toBe(false)
 expect(streamStopRetryDue({...row,state:'STOPPED'},row.accountId,now)).toBe(false)
 expect(streamStopRetryDue(row,'foreign',now)).toBe(false)
})

test('stop-only reconciliation requires the exact unbound pending operation and account',()=>{
 const unknown={...row,state:'UNKNOWN',inputId:null}
 expect(mayReconcilePendingStop(unknown,row.accountId,row.accountId,row.operationId,row.inputId)).toBe(true)
 expect(mayReconcilePendingStop({...unknown,state:'CLAIMED'},row.accountId,row.accountId,row.operationId,row.inputId)).toBe(true)
 for(const changed of [row,{...unknown,stopRequestedAt:null},{...unknown,state:'STOPPED'},{...unknown,operationId:'wrong'},{...unknown,accountId:'wrong'}])expect(mayReconcilePendingStop(changed,row.accountId,row.accountId,row.operationId,row.inputId)).toBe(false)
 expect(mayReconcilePendingStop(unknown,row.accountId,undefined,row.operationId,row.inputId)).toBe(false)
 expect(mayReconcilePendingStop(unknown,row.accountId,row.accountId,row.operationId,'../foreign')).toBe(false)
 expect(mayProcessStreamStop({...row,state:'STOP_BOUND'},row.accountId,row.accountId)).toBe(true)
 expect(mayProcessStreamStop({...row,state:'STOP_BOUND',stopRequestedAt:null},row.accountId,row.accountId)).toBe(false)
})

test('studio projects safe stop state only and never permits another request while pending',()=>{
 expect(studioStopProjection(null,true)).toEqual({providerBound:false,stopState:null,canRequestStop:false})
 expect(studioStopProjection(row,true)).toEqual({providerBound:true,stopState:'STOP_PENDING',canRequestStop:false})
 expect(studioStopProjection({...row,stopRequestedAt:null},true)).toEqual({providerBound:true,stopState:'BOUND',canRequestStop:true})
 expect(studioStopProjection({...row,stopRequestedAt:null},false).canRequestStop).toBe(false)
 expect(studioStopProjection({...row,state:'STOPPED'},true).stopState).toBe('STOPPED')
 expect(studioStopProjection({...row,state:'UNKNOWN',inputId:null,stopRequestedAt:null},true).stopState).toBe('UNBOUND')
})

test('stale start attempts and expired enabled inputs enter stop-only recovery',()=>{
 const now=new Date(STREAM_STOP_RETRY_MS+100)
 const started={...row,state:'ENABLED',stopRequestedAt:null,startRequestedAt:new Date(1),startDeadlineAt:new Date(now.getTime()+60000)}
 expect(certificationStopDue(started,row.accountId,now)).toBe(false)
 expect(certificationStopDue({...started,startDeadlineAt:now},row.accountId,now)).toBe(true)
 expect(certificationStopDue({...started,state:'START_PENDING'},row.accountId,now)).toBe(true)
 expect(certificationStopDue({...started,stopRequestedAt:new Date(2)},row.accountId,now)).toBe(true)
 expect(certificationStopDue({...started,startDeadlineAt:null},row.accountId,now)).toBe(true)
 expect(certificationStopDue({...started,state:'START_PENDING',updatedAt:now},row.accountId,now)).toBe(false)
 expect(certificationStopDue(started,'other',now)).toBe(false)
 expect(mayRequestStreamStop(started,'current-owner')).toBe(true)
 expect(studioStopProjection(started,true).canRequestStop).toBe(true)
})
