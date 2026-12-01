import {expect,test} from 'bun:test'
import {subscribeTransportInventory,invalidateTransportInventory} from './transport-inventory-signal'
test('inventory hints refresh only the intended account and provider',()=>{
 const calls:string[]=[]
 const off=subscribeTransportInventory('owner','provider',()=>calls.push('matching'))
 const off2=subscribeTransportInventory('other','provider',()=>calls.push('other account'))
 const off3=subscribeTransportInventory('owner','different',()=>calls.push('other provider'))
 invalidateTransportInventory('owner','provider')
 expect(calls).toEqual(['matching'])
 off();invalidateTransportInventory('owner','provider')
 expect(calls).toEqual(['matching'])
 off2();off3()
})
