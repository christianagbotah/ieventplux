import {test,expect} from 'bun:test'
import {promotionSpend,promotionStatus,type PromotionRow} from './promotion-overview'
test('stored campaign status is not a claim of live sponsored delivery',()=>{
 const row={status:'RUNNING',endsAt:'2026-12-01T00:00:00Z'} as PromotionRow
 expect(promotionStatus(row,false)).toBe('Recorded running · delivery disabled')
 expect(promotionStatus(row,true,Date.parse('2026-12-02'))).toBe('Recorded running · schedule ended')
 expect(promotionStatus({...row,status:'PAUSED'},false)).toBe('Paused')
})
test('invalid recorded amounts are flagged instead of presenting misleading budget remaining',()=>{
 expect(promotionSpend({budgetMinor:5000,spentMinor:1000})).toEqual({remainingMinor:4000,percent:20})
 for(const row of [{budgetMinor:500,spentMinor:501},{budgetMinor:500,spentMinor:-1},{budgetMinor:0.5,spentMinor:0}])expect(promotionSpend(row)).toBeNull()
 expect(promotionSpend({budgetMinor:0,spentMinor:0})).toEqual({remainingMinor:0,percent:0})
})
