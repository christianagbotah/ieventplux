import {expect,test} from 'bun:test'
import {privateRecordingStatus,privateRecordingVerified,privateRecordingLabel} from './private-recording-studio'
test('recording verification requires a matching eligible state',()=>{
 const raw={available:true,state:'AWAITING_RECORDING',canVerify:true}
 expect(privateRecordingStatus(raw)?.canVerify).toBe(true)
 for(const change of [{available:false},{state:'RECORDING_VERIFIED'},{state:'RECONCILIATION_REQUIRED'},{state:'LIVE'},{canVerify:'true'}])expect(privateRecordingStatus({...raw,...change})).toBeNull()
 expect(privateRecordingStatus({...raw,state:'RECORDING_VERIFIED',canVerify:false})?.state).toBe('RECORDING_VERIFIED')
 expect(privateRecordingStatus({...raw,state:'RECONCILIATION_REQUIRED',canVerify:false})?.canVerify).toBe(false)
 expect(privateRecordingLabel('RECORDING_VERIFIED')).toBe('Private recording verified')
})
test('private verification acknowledgement cannot claim a public replay',()=>{
 expect(privateRecordingVerified({state:'RECORDING_VERIFIED',publicReplayEnabled:false})).toBe(true)
 for(const raw of [null,{}, {state:'RECORDING_VERIFIED'},{state:'RECORDING_VERIFIED',publicReplayEnabled:true},{state:'LIVE',publicReplayEnabled:false}])expect(privateRecordingVerified(raw)).toBe(false)
})
