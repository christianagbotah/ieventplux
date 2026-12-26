import {expect,test} from 'bun:test'
import {privateEncoderStatus,privateEncoderPreparationResult,privateEncoderPrepareBody} from './private-encoder-preparation'

test('native encoder preparation matches the existing owner-scoped route contract',()=>{
 expect(privateEncoderPrepareBody('owner-1')).toEqual({action:'PROVISION',expectedUserId:'owner-1',acknowledgePrivateTest:true})
})

test('only an eligible unprepared status offers preparation; never retain provider or credential fields',()=>{
 const eligible={available:true,state:'UNPREPARED',canProvision:true,canReveal:false}
 expect(privateEncoderStatus({...eligible,inputId:'must not retain',streamKey:'must not retain'})).toEqual({state:'UNPREPARED',canProvision:true})
 expect(privateEncoderStatus({...eligible,canProvision:false,state:'DISABLED',canReveal:true})).toEqual({state:'DISABLED',canProvision:false})
 for(const raw of [
  null,[],{...eligible,available:false},{...eligible,state:'DISABLED'},{...eligible,state:'RECONCILIATION_REQUIRED'},
  {...eligible,state:'LIVE'},{...eligible,canReveal:true},{...eligible,canProvision:'true'}
 ])expect(privateEncoderStatus(raw)).toBeNull()
})

test('uncertain or public results cannot be represented as successfully prepared',()=>{
 expect(privateEncoderPreparationResult({state:'DISABLED',publicBroadcastEnabled:false})).toBe('PREPARED')
 expect(privateEncoderPreparationResult({state:'UNKNOWN',publicBroadcastEnabled:false})).toBe('NEEDS_REVIEW')
 for(const raw of [null,[],{state:'DISABLED',publicBroadcastEnabled:true},{state:'DISABLED'},{state:'LIVE',publicBroadcastEnabled:false}])expect(()=>privateEncoderPreparationResult(raw)).toThrow()
})
