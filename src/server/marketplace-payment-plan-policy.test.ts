import {expect,test} from 'bun:test'
import {marketplacePaymentPlan,marketplaceSandboxIntent} from './marketplace-payment-plan-policy'
const draft={id:'draft-123',currency:'GHS',totalMinor:70000},store={id:'store-123'},rule={key:'global',basisPoints:250,updatedAt:new Date('2026-11-28T00:00:00Z')}
test('immutable server-side amount and commission routing',()=>{const plan=marketplacePaymentPlan(draft,store,rule);expect(plan.reference.startsWith('PLAN-')).toBe(true);expect(plan.sourceId).toBe(draft.id);expect(plan.platformGrossMinor).toBe(1750);expect(plan.beneficiaryGrossMinor).toBe(68250);expect(plan.beneficiaryId).toBe(store.id);expect(plan.route).toBe('PROVIDER_SPLIT');expect(marketplacePaymentPlan(draft,store,rule)).toEqual(plan);expect(marketplacePaymentPlan(draft,store,{...rule,basisPoints:300}).snapshotHash).not.toBe(plan.snapshotHash);expect(marketplacePaymentPlan(draft,store,{...rule,updatedAt:new Date('2026-11-29T00:00:00Z')}).snapshotHash).not.toBe(plan.snapshotHash)})
test('uncertified zero or invalid commission and currency fail closed',()=>{for(const bps of [0,-1,10000,2.5])expect(()=>marketplacePaymentPlan(draft,store,{...rule,basisPoints:bps})).toThrow();expect(()=>marketplacePaymentPlan({...draft,totalMinor:1},store,rule)).toThrow();expect(()=>marketplacePaymentPlan({...draft,currency:'USD'},store,rule)).toThrow()})

test('test intent has a distinct immutable namespace, never a promoted PLAN reference',()=>{
 const plan=marketplacePaymentPlan(draft,store,rule),testIntent=marketplaceSandboxIntent(draft,store,rule)
 expect(testIntent.sourceId).toBe('sandbox:'+draft.id);expect(testIntent.reference.startsWith('TEST-MARKET-')).toBe(true)
 expect(testIntent.snapshotHash).not.toBe(plan.snapshotHash);expect(testIntent.reference).not.toBe(plan.reference)
 expect(testIntent.platformGrossMinor).toBe(plan.platformGrossMinor);expect(testIntent.beneficiaryGrossMinor).toBe(plan.beneficiaryGrossMinor)
 expect(marketplaceSandboxIntent(draft,store,rule)).toEqual(testIntent)
 expect(()=>marketplaceSandboxIntent({...draft,id:'bad/id'},store,rule)).toThrow()
})
