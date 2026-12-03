import {expect,test} from 'bun:test'
import {parseStudioRows,stopAcknowledgement,stopLabel} from './streaming-studio'
const row={id:'one',title:'Event stream',status:'SCHEDULED',event:{title:'Event'},providerBound:true,stopState:'BOUND',canRequestStop:true}
test('safe projection strips unrelated fields and blocks stale pending control',()=>{
 const [r]=parseStudioRows({items:[{...row,providerClaim:{inputId:'secret'},stopState:'STOP_PENDING'}]})
 expect(r.canRequestStop).toBe(false);expect(stopLabel(r)).toBe('Stop pending verification');expect(Object.keys(r)).not.toContain('providerClaim')
 expect(parseStudioRows({items:[row]})[0].canRequestStop).toBe(true)
 expect(parseStudioRows({items:[{...row,providerBound:false,stopState:null}]})[0].canRequestStop).toBe(false)
})
test('older or malformed projection never enables controls',()=>{
 for(const value of [{items:[{id:'one',title:'old'}]},{items:[{...row,stopState:'UNKNOWN'}]}, {items:[{...row,providerBound:false}]}])expect(()=>parseStudioRows(value)).toThrow()
 expect(()=>stopAcknowledgement({ok:true})).toThrow()
 expect(stopAcknowledgement({state:'STOP_PENDING'})).toBe('STOP_PENDING')
 expect(stopAcknowledgement({state:'STOPPED'})).toBe('STOPPED')
})
