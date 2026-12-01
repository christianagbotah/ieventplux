import {expect,test} from 'bun:test'
import {operationalReadAllowed,auditSummarySelect,deliverySummarySelect,outboxSummarySelect,adminLogPage} from './admin-operational-policy'
test('system logs and integration details are restricted to super administrators',()=>{
 for(const role of ['USER','SUPPORT','MODERATOR','FINANCE_ADMIN'])for(const root of ['audit','sms','outbox','ops','hubtel','integrations'])expect(operationalReadAllowed(role,root)).toBe(false)
 for(const root of ['audit','sms','outbox','ops','hubtel','integrations'])expect(operationalReadAllowed('SUPER_ADMIN',root)).toBe(true)
 expect(operationalReadAllowed('MODERATOR','moderation')).toBe(true)
})
test('log summaries never select raw payload, message contents, addresses or before/after evidence',()=>{
 expect(Object.keys(auditSummarySelect)).toEqual(['id','actorLabel','action','entityType','entityId','createdAt'])
 expect(Object.keys(deliverySummarySelect)).toEqual(['id','channel','status','provider','purpose','segmentsCount','createdAt'])
 expect(Object.keys(outboxSummarySelect)).toEqual(['id','type','status','runAt','attempts','maxAttempts','createdAt','completedAt'])
})
test('pagination bounds reject invalid and unbounded requests',()=>{
 expect(adminLogPage(new URLSearchParams())).toEqual({page:1,pageSize:50,offset:0})
 expect(adminLogPage(new URLSearchParams('page=2&pageSize=25'))).toEqual({page:2,pageSize:25,offset:25})
 for(const q of ['page=0','page=1.5','page=10001','pageSize=101','pageSize=0','pageSize=Infinity'])expect(adminLogPage(new URLSearchParams(q))).toBeNull()
})
