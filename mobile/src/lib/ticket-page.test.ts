import {expect,test} from 'bun:test'
import {appendTicketPage} from './ticket-page'
test('additional pages preserve prior passes and update duplicate states',()=>{
 const first=[{id:'a',status:'VALID'},{id:'b',status:'VALID'}]
 expect(appendTicketPage(first,[{id:'b',status:'CHECKED_IN'},{id:'c',status:'VALID'}])).toEqual([{id:'a',status:'VALID'},{id:'b',status:'CHECKED_IN'},{id:'c',status:'VALID'}])
 expect(appendTicketPage(first,[])).toEqual(first)
})
