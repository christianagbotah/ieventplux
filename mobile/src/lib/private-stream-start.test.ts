import {expect,test} from 'bun:test'
import {privateStartStatus,privateStartNotice} from './private-stream-start'
const disabled={available:true,state:'DISABLED',canStart:true,deadline:null}
test('private start controls only accept explicit eligible status',()=>{
 expect(privateStartStatus(disabled)?.canStart).toBe(true)
 for(const state of ['START_PENDING','INPUT_ENABLED','STOP_PENDING','STOPPED','RECONCILIATION_REQUIRED','LIVE'])expect(privateStartStatus({...disabled,state})).toBeNull()
 expect(privateStartStatus({...disabled,canStart:false,state:'STOP_PENDING'})?.state).toBe('STOP_PENDING')
 expect(privateStartStatus({...disabled,canStart:false,state:'INPUT_ENABLED',deadline:null})).toBeNull()
 expect(privateStartStatus({...disabled,canStart:false,state:'INPUT_ENABLED',deadline:'2026-12-13T12:03:00Z'})?.state).toBe('INPUT_ENABLED')
 expect(privateStartStatus({...disabled,deadline:'invalid'})).toBeNull()
 expect(privateStartStatus({...disabled,available:false})).toBeNull()
})
test('acknowledgement never represents provider input as public delivery',()=>{
 expect(privateStartNotice({state:'STOP_PENDING',publicBroadcastEnabled:false})).toContain('shutdown requested')
 expect(privateStartNotice({state:'INPUT_ENABLED',deadline:'2026-12-13T12:03:00Z',publicBroadcastEnabled:false})).toContain('not yet verified')
 for(const raw of [null,{state:'LIVE',publicBroadcastEnabled:false},{state:'INPUT_ENABLED',publicBroadcastEnabled:true},{state:'INPUT_ENABLED',publicBroadcastEnabled:false},{state:'STOP_PENDING'}])expect(()=>privateStartNotice(raw)).toThrow()
})
