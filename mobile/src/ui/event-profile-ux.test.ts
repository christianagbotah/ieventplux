import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('event booking precedes optional community and programme actions without losing routes',()=>{
 const s=read('../screens/EventDetailScreen.tsx')
 expect(s.indexOf('title="Tickets & entry"')).toBeLessThan(s.indexOf('title="Join the experience"'))
 expect(s.indexOf('title="Tickets & entry"')).toBeLessThan(s.indexOf('<EventProgrammeSections'))
 expect(s).toContain('qtyButton:{width:48,height:48')
 expect(s).toContain('Tickets appear once payment is confirmed.')
 expect(s).toContain('onReveal={revealEngagement}')
})
test('profile image controls are paired and still account-bound',()=>{
 const s=read('../screens/EditProfileScreen.tsx')
 expect(s).toContain('<CompactActionRow>')
 expect(s).toContain('expectedUserId')
 expect(s).toContain('Profile images may be publicly visible.')
 expect(s).toContain('fullWidth label={busy?')
})
test('web event controls wrap and profile upload remains available',()=>{
 const event=read('../../../src/portal/views/EventDetail.tsx'),me=read('../../../src/portal/views/Me.tsx')
 expect(event).toContain('flex min-w-0 flex-wrap items-center gap-1.5')
 expect(event).toContain('aria-label="Event actions"')
 expect(me).toContain('id="profileAvatar"')
 expect(me).toContain('id="profileBanner"')
 expect(me).toContain('My purchase requests')
})
