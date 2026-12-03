import {expect,test} from 'bun:test'
import {reserveStreamUsage,configuredStreamBudget} from './stream-reservation-policy'
test('reserves worst-case viewer minutes without billing or guessed usage',()=>{
 expect(reserveStreamUsage(60,500,120,60000,60,30000)).toEqual({reservedMinutes:60,reservedViewerMinutes:30000})
 for(const args of [[61,500,120,60000,60,30000],[60,501,120,60000,60,30000],[60,500,0,60000,0,0],[241,50,500,60000,0,0],[1,49,500,60000,0,0],[NaN,50,500,60000,0,0],[1.5,50,500,60000,0,0]])expect(()=>reserveStreamUsage(...args as [number,number,number,number,number,number])).toThrow()
})

test('server budget must match configured account and reject missing or invalid caps',()=>{
 const accountId='a'.repeat(32)
 const config={accountId,minutes:'240',viewerMinutes:'120000'}
 expect(configuredStreamBudget(accountId,config)).toEqual({maxAccountMinutes:240,maxAccountViewerMinutes:120000})
 for(const bad of [undefined,'','0','-1','1.5','1e3','Infinity','2147483648',' 10','10 ']){
  expect(()=>configuredStreamBudget(accountId,{...config,minutes:bad})).toThrow()
  expect(()=>configuredStreamBudget(accountId,{...config,viewerMinutes:bad})).toThrow()
 }
 expect(()=>configuredStreamBudget('b'.repeat(32),config)).toThrow()
 expect(()=>configuredStreamBudget(accountId,{...config,accountId:undefined})).toThrow()
 const caps=configuredStreamBudget(accountId,config)
 expect(()=>reserveStreamUsage(120,1000,caps.maxAccountMinutes,caps.maxAccountViewerMinutes,0,1)).toThrow()
})
