import {expect,test} from 'bun:test'
import {meetingLinkId,publicMeetingAppLink} from './personal-meeting-links'
const id='personal-12345678-1234-1234-1234-123456789abc'
test('public app link is strictly scoped to a meeting identifier; never contains a token',()=>{expect(publicMeetingAppLink({id,visibility:'PUBLIC'})).toBe('ieventplux://personal-meetings/'+id);expect(publicMeetingAppLink({id,visibility:'PRIVATE'})).toBeUndefined();for(const invalid of [undefined,null,'https://evil.example',id+'?invite=secret',id+'/extra','personal-zzzzzzzz-1234-1234-1234-123456789abc']){expect(meetingLinkId(invalid)).toBeUndefined();expect(publicMeetingAppLink({id:String(invalid),visibility:'PUBLIC'})).toBeUndefined()}})
