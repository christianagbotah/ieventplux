import {test,expect} from 'bun:test'
import {plannerInput,validPlannerResult,type PlannerResult} from './native-planner'
const input=plannerInput('THIS_WEEKEND',' Accra ','2','100.50',['music','music'])!
test('party and cedi budget are validated before submitting the catalogue plan',()=>{
 expect(input).toEqual({window:'THIS_WEEKEND',city:'Accra',partySize:2,budgetMinor:10050,interests:['music']})
 for(const party of ['','0','13','2.5','1e1'])expect(plannerInput('THIS_WEEKEND','',party,'',[])).toBeNull()
 for(const budget of ['-1','1.001','1e2','0','100001'])expect(plannerInput('THIS_WEEKEND','','2',budget,[])).toBeNull()
 expect(plannerInput('NEXT_7_DAYS','','1','',[])?.budgetMinor).toBeUndefined()
})
test('partial prices cannot be shown as a complete party total',()=>{
 const base={summary:'Test',degraded:true,note:null,budgetNote:null,window:{kind:input.window,label:'Weekend',start:'2026-12-05',end:'2026-12-07'},partySize:2,budgetMinor:10050,estTotalMinor:null,estPerPersonMinor:null,knownSubtotalMinor:10000,unknownCount:1,empty:false,days:[{date:'2026-12-05',picks:[{event:{id:'a',title:'A',startsAt:'2026-12-05T10:00:00Z'},reason:'Catalogue',estMinor:5000,availability:'ESTIMATED'},{event:{id:'b',title:'B',startsAt:'2026-12-05T12:00:00Z'},reason:'Catalogue',estMinor:null,availability:'UNCONFIRMED'}]}]} as PlannerResult
 expect(validPlannerResult(base,input)).toBe(true)
 expect(validPlannerResult({...base,estTotalMinor:10000},input)).toBe(false)
 expect(validPlannerResult({...base,partySize:3},input)).toBe(false)
 expect(validPlannerResult({...base,unknownCount:0},input)).toBe(false)
 expect(validPlannerResult({...base,knownSubtotalMinor:0},input)).toBe(false)
})
