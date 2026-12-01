import {expect,test} from 'bun:test'
import {moderationActions,moderationStatus} from './moderation-decision-policy'
test('review and dismiss never pretend to remove content or suspend an unsupported target',()=>{
 expect(moderationActions('ORG','OPEN')).toEqual(['DISMISS','REVIEWING'])
 expect(moderationActions('EVENT','OPEN')).toEqual(['DISMISS','REVIEWING','REMOVE_CONTENT'])
 expect(moderationActions('USER','REVIEWING')).toEqual(['DISMISS','SUSPEND_USER'])
 expect(moderationActions('DIRECT_MESSAGE','OPEN')).toEqual(['DISMISS','REVIEWING','REMOVE_CONTENT','SUSPEND_USER'])
 expect(moderationActions('JOB_LISTING','OPEN')).toEqual([])
 for(const status of ['ACTIONED','DISMISSED'])expect(moderationActions('COMMENT',status)).toEqual([])
})
test('review remains open and only final decisions resolve a report',()=>{
 expect(moderationStatus('REVIEWING')).toBe('REVIEWING')
 expect(moderationStatus('DISMISS')).toBe('DISMISSED')
 expect(moderationStatus('REMOVE_CONTENT')).toBe('ACTIONED')
 expect(moderationStatus('SUSPEND_USER')).toBe('ACTIONED')
 expect(()=>moderationStatus('UNKNOWN')).toThrow()
})
