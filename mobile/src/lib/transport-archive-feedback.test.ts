import {expect,test} from 'bun:test'
import {archiveFeedback} from './transport-archive-feedback'
test('archive acknowledgement reports committed cascade counts, not assumed outcomes',()=>{
 expect(archiveFeedback('vehicle','v',{id:'v',state:'ARCHIVED',cancelledDepartures:3,endedAssignments:2})).toContain('3 departure allocation(s) cancelled. 2 driver')
 expect(archiveFeedback('route','r',{id:'r',state:'ARCHIVED',cancelledDepartures:0})).toContain('0 departure')
 for(const patch of [{id:'other'},{state:'DRAFT'},{cancelledDepartures:-1},{endedAssignments:undefined}])expect(()=>archiveFeedback('vehicle','v',{id:'v',state:'ARCHIVED',cancelledDepartures:1,endedAssignments:1,...patch})).toThrow()
})
