import {expect,test} from 'bun:test'
import {creatorDashboardSummary} from './creator-dashboard'
const metrics={counts:{followers:52,published:3,draft:1,live:0,ticketsSold:19},finance:{grossSalesMinor:34500,availablePayoutMinor:7000}}
test('only projects verified overview counters and role-authorized gross ticket sales',()=>{
 expect(creatorDashboardSummary(metrics,'OWNER')).toEqual({followers:52,published:3,drafts:1,live:0,tickets:19,grossSalesMinor:34500})
 expect(creatorDashboardSummary(metrics,'EVENT_MANAGER')?.grossSalesMinor).toBeNull()
 expect(creatorDashboardSummary(metrics,'EVENT_MANAGER')?.followers).toBe(52)
})
test('does not invent amounts or counts when data is unavailable or invalid',()=>{
 expect(creatorDashboardSummary(null,'OWNER')).toBeNull()
 expect(creatorDashboardSummary({...metrics,counts:{...metrics.counts,followers:-1}},'OWNER')).toBeNull()
 expect(creatorDashboardSummary({...metrics,finance:null},'OWNER')?.grossSalesMinor).toBeNull()
 expect(creatorDashboardSummary({...metrics,finance:{grossSalesMinor:0}},'OWNER')?.grossSalesMinor).toBe(0)
 expect(creatorDashboardSummary({...metrics,finance:{grossSalesMinor:'34500'}},'OWNER')?.grossSalesMinor).toBeNull()
 expect(creatorDashboardSummary({...metrics,counts:{...metrics.counts,ticketsSold:null}},'CHECKIN_STAFF')?.tickets).toBeNull()
})
