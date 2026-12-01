import {test,expect} from 'bun:test'
import {inboxReadPath,shouldClearDirectRead,inboxRefreshPage} from './direct-inbox-read'
test('all account-scoped reads encode the expected current account',()=>{
 const queries:Record<string,string>[]=[{page:'3'},{id:'thread',before:'cursor'},{contacts:'1',q:'A & B'}]
 for(const query of queries){
  const path=inboxReadPath('account?x=1',query)
  const params=new URLSearchParams(path.split('?')[1])
  expect(params.get('expectedUserId')).toBe('account?x=1')
  for(const [key,value] of Object.entries(query))expect(params.get(key)).toBe(value!)
 }
})
test('refresh retains the selected page and invalid access clears stale reads',()=>{
 expect(inboxRefreshPage(3)).toBe(3)
 expect(inboxRefreshPage(3,4)).toBe(4)
 expect(inboxRefreshPage(0)).toBe(1)
 for(const status of [401,403,404,409])expect(shouldClearDirectRead(status)).toBe(true)
 for(const status of [undefined,0,429,500])expect(shouldClearDirectRead(status)).toBe(false)
})
