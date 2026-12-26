import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {purchaseTracking,type PurchaseRequestRow} from '../portal/lib/marketplace-requests'
import {purchaseTracking as nativeTracking} from '../../mobile/src/lib/marketplace-requests'
const row={id:'qa',status:'REQUESTED',totalMinor:100,currency:'GHS',unitCount:1,createdAt:'2026-11-29',items:[]} as PurchaseRequestRow
test('tracking reflects only real server state, including expiry and terminal decisions',()=>{
 const now=1000,hold={id:'h',status:'HELD' as const,expiresAt:new Date(2000).toISOString(),releasedAt:null}
 for(const [input,step] of [[row,1],[{...row,status:'ACKNOWLEDGED'},2],[{...row,status:'ACKNOWLEDGED',stockHold:hold},3],[{...row,status:'ACKNOWLEDGED',stockHold:{...hold,checkoutDraft:{id:'d',status:'PREPARED',totalMinor:100,currency:'GHS',unitCount:1,closedAt:null}}},4],[{...row,status:'DECLINED'},0]] as [PurchaseRequestRow,number][]){expect(purchaseTracking(input,now).step).toBe(step);expect(nativeTracking(input,now)).toEqual(purchaseTracking(input,now))}
 expect(purchaseTracking({...row,status:'ACKNOWLEDGED',stockHold:hold},2000).step).toBe(2)
})
test('activity route derives identity from session and limits data to participant',()=>{
 const route=readFileSync(new URL('../app/api/v1/marketplace/activity/route.ts',import.meta.url),'utf8')
 const svc=readFileSync(new URL('./services/marketplace-requests.ts',import.meta.url),'utf8')
 expect(route).toContain('await requireUser()')
 expect(route).toContain("listMarketplaceActivity(user.id,role,req.nextUrl.searchParams.get('cursor'))")
 expect(route).toContain("expected!==null&&expected!==user.id")
 expect(route).toContain('private, no-store')
 expect(svc).toContain("role==='buyer'?{buyerId:userId}:{store:{ownerId:userId}}")
 expect(svc).toContain("findFirst({where:{AND:[scope,{id:cursor}]}")
 expect(svc).toContain("where:anchor?{AND:[scope,")
 expect(svc).toContain('take:51')
})
