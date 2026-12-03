import {expect,test} from 'bun:test'
import {reserveStreamUsage} from './stream-reservation-policy'
test('reserves worst-case viewer minutes without billing or guessed usage',()=>{
 expect(reserveStreamUsage(60,500,120,60000,60,30000)).toEqual({reservedMinutes:60,reservedViewerMinutes:30000})
 for(const args of [[61,500,120,60000,60,30000],[60,501,120,60000,60,30000],[60,500,0,60000,0,0],[241,50,500,60000,0,0],[1,49,500,60000,0,0],[NaN,50,500,60000,0,0],[1.5,50,500,60000,0,0]])expect(()=>reserveStreamUsage(...args as [number,number,number,number,number,number])).toThrow()
})
