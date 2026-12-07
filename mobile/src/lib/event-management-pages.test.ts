import {expect,test} from 'bun:test'
import {managementPages,verifyManagementPage} from './event-management-pages'
test('orders and attendees keep independent pages',()=>{
 const initial={orders:1,attendees:1}
 const orders=managementPages(initial,'orders',3)
 expect(orders).toEqual({orders:3,attendees:1})
 expect(managementPages(orders,'attendees',2)).toEqual({orders:3,attendees:2})
 expect(initial).toEqual({orders:1,attendees:1})
 for(const invalid of [0,1.5,NaN])expect(()=>managementPages(initial,'orders',invalid)).toThrow()
})
test('private list requires exact requested page and bounded response',()=>{
 const page={items:[],page:2,pageSize:25,total:25}
 expect(()=>verifyManagementPage(page,2)).not.toThrow()
 expect(()=>verifyManagementPage(page,1)).toThrow()
 expect(()=>verifyManagementPage({...page,pageSize:50},2)).toThrow()
 expect(()=>verifyManagementPage({...page,items:Array(26).fill(null)},2)).toThrow()
})
