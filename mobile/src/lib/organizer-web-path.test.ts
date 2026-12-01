import {expect,test} from 'bun:test'
import {organizerWebLinks} from './organizer-web-path'
test('web-only shortcuts stay on explicit selected organization',()=>{
 const links=organizerWebLinks('org & second','OWNER')
 expect(links.map(x=>x.key)).toEqual(['finance','team','billing','settings'])
 for(const l of links)expect(new URLSearchParams(l.path.split('?')[1]).get('orgId')).toBe('org & second')
 expect(organizerWebLinks('other','FINANCE').map(x=>x.key)).toEqual(['finance'])
 expect(organizerWebLinks('other','ANALYST').map(x=>x.key)).toEqual(['finance'])
 expect(organizerWebLinks('other','CHECKIN_STAFF')).toEqual([])
 expect(organizerWebLinks('','OWNER')).toEqual([])
})
