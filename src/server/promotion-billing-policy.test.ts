import {expect,test} from 'bun:test'
import {PAID_PROMOTIONS_CERTIFIED,promotionCharge,validPromotionMoney} from './promotion-billing-policy'
const now=new Date('2026-11-30T00:00:00Z'),c={status:'RUNNING',startsAt:new Date('2026-11-29T00:00:00Z'),endsAt:new Date('2026-12-01T00:00:00Z'),spentMinor:499,budgetMinor:500,cpmMinor:1000}
test('paid promotion billing remains locked until independent certification',()=>{expect(PAID_PROMOTIONS_CERTIFIED).toBe(false)})
test('campaign decisions reject stale state, invalid money and overspend',()=>{
 expect(promotionCharge(c,'IMPRESSION',now)).toEqual({amount:1})
 expect(promotionCharge({...c,spentMinor:500},'IMPRESSION',now).reason).toBe('budget_exhausted')
 expect(promotionCharge({...c,status:'PAUSED'},'IMPRESSION',now).reason).toBe('not_running')
 expect(promotionCharge({...c,endsAt:now},'IMPRESSION',now).reason).toBe('outside_schedule')
 expect(promotionCharge({...c,cpmMinor:NaN},'IMPRESSION',now).reason).toBe('invalid_budget')
 expect(promotionCharge(c,'CLICK',now).amount).toBe(0)
 for(const n of [NaN,Infinity,0,-1,500.5,2147483648,'500'])expect(validPromotionMoney(n,500)).toBe(false)
 expect(validPromotionMoney(500,500)).toBe(true)
})
