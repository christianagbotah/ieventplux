import {expect,test} from 'bun:test'
import {nativeStudioPage,canRequestNativeStreamStop,nativeStreamStatus,nativeStreamStopNotice,nativeSchedulePayload,nativeScheduleAcknowledged,BLANK_STUDIO_SCHEDULE,type NativeStudioBroadcast} from './native-stream-studio'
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

const events=[{id:'event-1',status:'PUBLISHED'},{id:'event-2',status:'CANCELLED'}]
const draft={...BLANK_STUDIO_SCHEDULE,eventId:'event-1',title:'  Launch event  '}
test('native scheduling matches the server policy and never submits price metadata for free access',()=>{
 expect(nativeSchedulePayload({...draft,price:'12.00',replayPrice:'20'},events,'owner')).toEqual({expectedUserId:'owner',eventId:'event-1',title:'Launch event',accessPolicy:'FREE',viewerCapacity:500})
 const paid=nativeSchedulePayload({...draft,accessPolicy:'PAID',price:'12.25',replayPrice:'5'},events,'owner')
 expect(paid.priceMinor).toBe(1225);expect(paid.replayPriceMinor).toBe(500)
 expect('replayPriceMinor' in nativeSchedulePayload({...draft,accessPolicy:'PAID',price:'1.00'},events,'owner')).toBe(false)
 for(const capacity of ['49','20001','50.1','1e3',''])expect(()=>nativeSchedulePayload({...draft,capacity},events,'owner')).toThrow()
 for(const price of ['0','0.99','1.001','1e3','-1','99999999'])expect(()=>nativeSchedulePayload({...draft,accessPolicy:'PAID',price},events,'owner')).toThrow()
 expect(()=>nativeSchedulePayload({...draft,eventId:'event-2'},events,'owner')).toThrow()
 expect(()=>nativeSchedulePayload({...draft,eventId:'other'},events,'owner')).toThrow()
 expect(()=>nativeSchedulePayload({...draft,title:'  '},events,'owner')).toThrow()
 expect(()=>nativeSchedulePayload(draft,events,'')).toThrow()
})
test('a schedule success requires exact event identity and scheduled status',()=>{
 expect(nativeScheduleAcknowledged({broadcast:{id:'b',eventId:'event-1',status:'SCHEDULED'}},'event-1')).toBe(true)
 for(const response of [null,{}, {broadcast:{id:'b',eventId:'other',status:'SCHEDULED'}},{broadcast:{id:'b',eventId:'event-1',status:'LIVE'}},{broadcast:{id:'',eventId:'event-1',status:'SCHEDULED'}}])expect(nativeScheduleAcknowledged(response,'event-1')).toBe(false)
})

test('studio pagination accepts exact pages and remains compatible with older servers',()=>{
 expect(nativeStudioPage({items:[row],page:2,hasMore:true},2)).toEqual({items:[row],page:2,hasMore:true,paginationAvailable:true})
 expect(nativeStudioPage({items:[row]},1)).toEqual({items:[row],page:1,hasMore:false,paginationAvailable:false})
 expect(()=>nativeStudioPage({items:[row]},2)).toThrow()
 expect(()=>nativeStudioPage({items:[row],page:1,hasMore:false},2)).toThrow()
})
