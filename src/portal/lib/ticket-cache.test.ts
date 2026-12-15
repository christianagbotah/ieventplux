import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8')
test('web wallet cache namespaces by owner and ignores unscoped legacy entries',()=>{
 const source=read('./ticket-cache.ts')
 expect(source).toContain('encodeURIComponent(owner)')
 expect(source).toContain('listKey(owner)')
 expect(source).toContain('detailPrefix(owner)+encodeURIComponent(id)')
 expect(source).not.toContain('>(LEGACY_LIST_KEY)')
 const store=read('../store.ts')
 expect(store).toMatch(/if\(state\.user&&state\.user\.id!==user\?\.id\)\s*\{\s*clearTicketCache\(\)/)
 expect(store).toContain('clearUserPendingScans(state.user.id)')
})
test('web wallet remounts by account and does not reuse cache after authorization failures',()=>{
 const source=read('../views/Me.tsx')
 expect(source).toContain("key={owner??'guest'}")
 expect(source).toContain('usePortal.getState().user?.id===owner')
 expect(source).toContain("err.code==='NETWORK_ERROR'?readCachedTicketList(owner)")
 expect(source).toContain("err.code==='NETWORK_ERROR'?readCachedTicketDetail(owner,row.id)")
 expect(source).toContain('appendTicketPage(tickets,data.items)')
})
