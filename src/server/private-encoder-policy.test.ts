import {expect,test} from 'bun:test'
import {privateEncoderScope,privateEncoderAction} from './private-encoder-policy'
const env={IEVENTPLUX_STREAM_ENCODER_PREPARATION_ENABLED:'yes',IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_START_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_STREAM_STOP_WORKER_ENABLED:'yes',IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID:'broadcast',IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID:'owner',CF_STREAM_ACCOUNT_ID:'a'.repeat(32),CF_STREAM_API_TOKEN:'synthetic_mock_token_only',IEVENTPLUX_STREAM_MAX_RESERVED_MINUTES:'6',IEVENTPLUX_STREAM_MAX_RESERVED_VIEWER_MINUTES:'300'}
test('exact scope, complete credentials, worker and explicit reservation budgets required',()=>{
 expect(privateEncoderScope(env,'broadcast','owner')?.accountId).toBe(env.CF_STREAM_ACCOUNT_ID)
 expect(privateEncoderScope(env,'other','owner')).toBeNull()
 expect(privateEncoderScope(env,'broadcast','other')).toBeNull()
 for(const key of Object.keys(env))expect(privateEncoderScope({...env,[key]:undefined},'broadcast','owner')).toBeNull()
 for(const amount of ['0','-1','1e6','2147483648'])expect(privateEncoderScope({...env,IEVENTPLUX_STREAM_MAX_RESERVED_MINUTES:amount},'broadcast','owner')).toBeNull()
})
test('private preparation and reveal require explicit owner acknowledgement',()=>{
 const body={action:'PROVISION',expectedUserId:'owner',acknowledgePrivateTest:true}
 expect(privateEncoderAction(body,'owner')).toBe('PROVISION')
 expect(privateEncoderAction({...body,action:'REVEAL'},'owner')).toBe('REVEAL')
 for(const patch of [{action:'START'},{action:'ROTATE'},{expectedUserId:'other'},{acknowledgePrivateTest:false},{minutes:240},{accountId:'another'}])expect(()=>privateEncoderAction({...body,...patch},'owner')).toThrow()
})
