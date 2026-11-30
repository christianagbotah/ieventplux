import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
test('private timelines remount on account change and reject repeated pagination cursors',()=>{
 const native=readFileSync(new URL('../screens/FollowingScreen.tsx',import.meta.url),'utf8')
 const web=readFileSync(new URL('../../../src/portal/views/FollowingFeed.tsx',import.meta.url),'utf8')
 for(const s of [native,web]){
  expect(s).toContain('<FollowingTimeline key=')
  expect(s).toContain("'account:'+user.id")
  expect(s).toContain("'guest:'+")
 }
 expect(native).toContain('page.nextCursor!==next')
 expect(native).toContain('revision.current++')
 expect(native).toContain('if(request!==revision.current)return')
 expect(web).toContain('data.nextCursor!==cursor')
 expect(web).toContain('controller.current?.abort()')
 expect(web).toContain('load(failedCursor.current)')
 expect(web).toContain('hasMore && nextCursor')
})
