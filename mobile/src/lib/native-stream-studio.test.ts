import {expect,test} from 'bun:test'
import {canRequestNativeStreamStop,nativeStreamStatus,nativeStreamStopNotice,type NativeStudioBroadcast} from './native-stream-studio'
const row:NativeStudioBroadcast={id:'b',title:'Broadcast',status:'LIVE',event:{title:'Event'},providerBound:true,stopState:'BOUND',canRequestStop:true}
test('only an expressly authorized bound or unbound claim permits stop',()=>{
 expect(canRequestNativeStreamStop(row)).toBe(true)
 expect(canRequestNativeStreamStop({...row,stopState:'UNBOUND'})).toBe(true)
 for(const state of ['STOPPED','STOP_PENDING',null,undefined] as const)expect(canRequestNativeStreamStop({...row,stopState:state})).toBe(false)
 for(const permitted of [false,undefined])expect(canRequestNativeStreamStop({...row,canRequestStop:permitted})).toBe(false)
 for(const bound of [false,undefined])expect(canRequestNativeStreamStop({...row,providerBound:bound})).toBe(false)
})
test('metadata and uncertain claims never assert delivery or verified disconnection',()=>{
 expect(nativeStreamStatus(row)).toContain('not verified')
 expect(nativeStreamStatus({...row,stopState:'STOP_PENDING'})).toContain('awaiting verification')
 expect(nativeStreamStatus({...row,stopState:'UNBOUND'})).toContain('not confirmed')
 expect(nativeStreamStatus({...row,stopState:'STOPPED'})).toBe('Provider disconnection verified')
 expect(nativeStreamStatus({...row,providerBound:false,stopState:null})).toContain('simulated metadata')
 expect(nativeStreamStatus({...row,providerBound:undefined,stopState:'STOPPED'})).toContain('unavailable')
 expect(nativeStreamStatus({...row,stopState:undefined})).toContain('unavailable')
})
test('only known stop acknowledgements yield notices',()=>{
 expect(nativeStreamStopNotice('STOP_PENDING')).toContain('not yet verified')
 expect(nativeStreamStopNotice('STOPPED')).toBe('Provider disconnection verified.')
 for(const value of [null,undefined,'LIVE','OK',{}])expect(()=>nativeStreamStopNotice(value)).toThrow()
})
