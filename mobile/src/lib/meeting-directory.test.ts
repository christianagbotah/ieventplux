import {expect,test} from 'bun:test'
import {meetingDirectoryPath,mergeMeetingPages} from './meeting-directory'
test('directory encodes user search and cursor without extra query injection',()=>{const url=new URL('https://example.invalid'+meetingDirectoryPath(' x&limit=99 ','stamp~id'));expect(url.searchParams.get('q')).toBe('x&limit=99');expect(url.searchParams.get('limit')).toBe('30');expect(url.searchParams.get('cursor')).toBe('stamp~id')})
test('overlapping pages retain unique records and refreshed data',()=>{expect(mergeMeetingPages([{id:'1',title:'old'},{id:'2',title:'two'}],[{id:'1',title:'new'},{id:'3',title:'three'}])).toEqual([{id:'1',title:'new'},{id:'2',title:'two'},{id:'3',title:'three'}])})

test('meeting directory carries exact expected account without query injection',()=>{const url=new URL('https://example.invalid'+meetingDirectoryPath('x&expectedUserId=other',null,'account-1'));expect(url.searchParams.getAll('expectedUserId')).toEqual(['account-1']);expect(url.searchParams.get('q')).toBe('x&expectedUserId=other')})
