import {expect,test} from 'bun:test'
import {canScheduleBroadcast,canStartBroadcast,validCapacity,validPassPrice,cediPrice,studioAck} from './broadcast-studio-policy'
test('only reviewed simulator states start, never expired or unpublished events',()=>{
 expect(canStartBroadcast('PUBLISHED','SCHEDULED','simulator')).toBe(true)
 expect(canStartBroadcast('LIVE','SCHEDULED','simulator')).toBe(true)
 for(const [event,status,provider] of [['DRAFT','SCHEDULED','simulator'],['CANCELLED','SCHEDULED','simulator'],['ENDED','SCHEDULED','simulator'],['PUBLISHED','ENDED','simulator'],['PUBLISHED','LIVE','simulator'],['PUBLISHED','SCHEDULED','cloudflare-stream']])expect(canStartBroadcast(event!,status!,provider!)).toBe(false)
 expect(canScheduleBroadcast('DRAFT')).toBe(true);expect(canScheduleBroadcast('CANCELLED')).toBe(false)
})
test('capacity and paid metadata reject coercion, fractions and unsupported zero replay overrides',()=>{
 for(const n of [49,20001,50.5,NaN,'500'])expect(validCapacity(n)).toBe(false)
 expect(validCapacity(500)).toBe(true)
 for(const n of [0,-100,100.5,2147483648,'100'])expect(validPassPrice(n)).toBe(false)
 expect(cediPrice('50.25')).toBe(5025)
 for(const s of ['','0','1.005','1e3','-10'])expect(cediPrice(s)).toBeNull()
})
test('do not show success without an exact simulated transition acknowledgement',()=>{
 expect(studioAck({id:'b',status:'ENDED',simulated:true,recordingStatus:'AVAILABLE'},'b','ENDED')).toBe(true)
 for(const row of [{id:'other',status:'ENDED',simulated:true,recordingStatus:'AVAILABLE'},{id:'b',status:'ENDED',simulated:false,recordingStatus:'AVAILABLE'},{id:'b',status:'ENDED',simulated:true,recordingStatus:'PROCESSING'},null])expect(studioAck(row,'b','ENDED')).toBe(false)
})
