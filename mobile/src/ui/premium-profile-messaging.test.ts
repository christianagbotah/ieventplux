import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('both inboxes expose local unread and request filters without claiming global counts',()=>{
 for(const path of ['../screens/DirectMessagesScreen.tsx','../../../src/portal/views/DirectMessages.tsx']){
  const source=read(path)
  for(const value of ["inboxFilter==='unread'?!!r.unread:r.status==='PENDING'",'Showing matches on this page','No matching conversations on this page','Share chat activity','Message delivery pending','Check delivery','Report message','DirectCallControls'])expect(source).toContain(value)
 }
})
test('both profile surfaces retain original identity, edit and email verification actions',()=>{
 const native=read('../screens/AccountScreen.tsx'),web=read('../../../src/portal/views/Me.tsx')
 for(const source of [native,web]){
  expect(source).toContain('Edit profile and branding')
  expect(source).toContain('Email verified')
  expect(source).toContain("memberships.length===1?'Organization':'Organizations'")
  expect(source).toContain('My purchase requests')
 }
 expect(web).toContain("navigate('/me?tab=profile',{replace:true})")
 expect(web).toContain('id="profileAvatar"')
 expect(web).toContain('id="profileBanner"')
})
