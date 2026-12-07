import {expect,test} from 'bun:test'
import {nextOrderCursor} from './order-history'
test('valid cursor points to last private order',()=>{expect(nextOrderCursor({items:[{id:'a'},{id:'b'}],hasMore:true,nextCursor:'b'},null)).toBe('b')})
test('legacy first page remains readable without pretending older pages exist',()=>{expect(nextOrderCursor({items:[{id:'a'}]},null)).toBeNull();expect(()=>nextOrderCursor({items:[{id:'a'}]},'b')).toThrow()})
test('malformed or repeated cursor is rejected',()=>{for(const nextCursor of ['a','../b',null])expect(()=>nextOrderCursor({items:[{id:'a'},{id:'b'}],hasMore:true,nextCursor},null)).toThrow();expect(()=>nextOrderCursor({items:[{id:'b'}],hasMore:true,nextCursor:'b'},'b')).toThrow()})
test('last page has no cursor',()=>expect(nextOrderCursor({items:[],hasMore:false},'b')).toBeNull())
