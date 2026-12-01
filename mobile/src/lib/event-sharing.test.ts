import {expect,test} from 'bun:test'
import {publicEventLinks} from './event-sharing'
const event={id:'event-id',slug:'public-event',visibility:'PUBLIC',status:'PUBLISHED'}
test('native share and calendar use exact same-site public routes',()=>{
 expect(publicEventLinks(event)).toEqual({share:'/#/event/public-event',calendar:'/api/v1/events/event-id/ics'})
 for(const status of ['LIVE','POSTPONED','ENDED'])expect(publicEventLinks({...event,status})).not.toBeNull()
})
test('private, draft, cancelled and malformed links are not exported',()=>{
 for(const patch of [{visibility:'INVITE_ONLY'},{visibility:'UNLISTED'},{status:'DRAFT'},{status:'SCHEDULED'},{status:'CANCELLED'},{slug:'//example.com'},{id:'../other'},{slug:''}])expect(publicEventLinks({...event,...patch})).toBeNull()
})
