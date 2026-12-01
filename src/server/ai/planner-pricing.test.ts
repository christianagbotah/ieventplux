import {test,expect} from 'bun:test'
import {plannerTicketEstimate,plannerCost,ghanaPlannerWindow} from './planner-pricing'
const now=new Date('2026-12-01T12:00:00Z')
const tier={priceMinor:5000,currency:'GHS',quota:10,soldCount:4,reservedCount:3,perBuyerLimit:4,saleStartsAt:null,saleEndsAt:null}
test('unknown, foreign currency, closed sale, reservation and buyer limits never become free prices',()=>{
 expect(plannerTicketEstimate([],2,now).estMinor).toBeNull()
 for(const patch of [{currency:'USD'},{reservedCount:5},{perBuyerLimit:1},{saleStartsAt:new Date('2026-12-02')},{saleEndsAt:now},{priceMinor:-1}])expect(plannerTicketEstimate([{...tier,...patch}],2,now).estMinor).toBeNull()
 expect(plannerTicketEstimate([{...tier,priceMinor:0}],2,now).estMinor).toBe(0)
 expect(plannerTicketEstimate([{...tier,quota:0}],2,now).estMinor).toBe(5000)
 expect(plannerTicketEstimate([{...tier,priceMinor:100,reservedCount:6},tier],2,now).estMinor).toBe(5000)
})
test('partial estimates are not presented as complete budgets',()=>{
 expect(plannerCost([{estMinor:5000},{estMinor:null}],2)).toEqual({estPerPersonMinor:null,estTotalMinor:null,knownSubtotalMinor:10000,unknownCount:1})
 expect(plannerCost([{estMinor:0},{estMinor:5000}],2).estTotalMinor).toBe(10000)
 expect(plannerCost([{estMinor:0}],2).estTotalMinor).toBe(0)
 expect(plannerCost([],2).estTotalMinor).toBeNull()
})
test('Ghana weekend boundaries use UTC and Sunday belongs to current weekend',()=>{
 const sunday=new Date('2026-12-06T12:00:00Z')
 expect(ghanaPlannerWindow('THIS_WEEKEND',sunday).start.toISOString()).toBe('2026-12-05T00:00:00.000Z')
 expect(ghanaPlannerWindow('THIS_WEEKEND',sunday).end.toISOString()).toBe('2026-12-07T00:00:00.000Z')
 expect(ghanaPlannerWindow('NEXT_WEEKEND',sunday).start.toISOString()).toBe('2026-12-12T00:00:00.000Z')
})
