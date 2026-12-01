import type {DiscoveryEventCard} from '../api/client'
export const plannerWindows=['THIS_WEEKEND','NEXT_WEEKEND','NEXT_7_DAYS'] as const
export type PlannerWindow=typeof plannerWindows[number]
export type PlannerInput={window:PlannerWindow;city:string;partySize:number;budgetMinor?:number;interests:string[]}
export type PlannerPick={event:DiscoveryEventCard;reason:string;estMinor:number|null;availability:'ESTIMATED'|'UNCONFIRMED'}
export type PlannerResult={summary:string;degraded:boolean;note:string|null;budgetNote:string|null;window:{kind:string;label:string;start:string;end:string};partySize:number;budgetMinor:number|null;estTotalMinor:number|null;estPerPersonMinor:number|null;knownSubtotalMinor:number;unknownCount:number;days:{date:string;picks:PlannerPick[]}[];empty:boolean}
export function plannerInput(window:PlannerWindow,city:string,party:string,budget:string,interests:string[]):PlannerInput|null{
 if(!plannerWindows.includes(window)||!/^\d{1,2}$/.test(party.trim()))return null
 const partySize=Number(party.trim())
 if(partySize<1||partySize>12)return null
 const value=budget.trim()
 if(value&&!/^\d{1,6}(?:\.\d{1,2})?$/.test(value))return null
 const budgetMinor=value?Math.round(Number(value)*100):undefined
 if(budgetMinor!==undefined&&(budgetMinor<=0||budgetMinor>10000000))return null
 return {window,city:city.trim().slice(0,60),partySize,...(budgetMinor===undefined?{}:{budgetMinor}),interests:[...new Set(interests)].slice(0,4)}
}
export function validPlannerResult(value:PlannerResult,input:PlannerInput){
 if(!value||value.partySize!==input.partySize||value.window?.kind!==input.window||value.budgetMinor!==(input.budgetMinor??null)||!Array.isArray(value.days))return false
 const seen=new Set<string>()
 let known=0,unknown=0,count=0
 for(const day of value.days){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day.date)||!Array.isArray(day.picks))return false
  for(const pick of day.picks){
   if(!pick.event?.id||seen.has(pick.event.id)||typeof pick.event.title!=='string'||!Number.isFinite(Date.parse(pick.event.startsAt)))return false
   seen.add(pick.event.id);count++
   if(pick.estMinor===null&&pick.availability==='UNCONFIRMED')unknown++
   else if(Number.isSafeInteger(pick.estMinor)&&pick.estMinor!>=0&&pick.availability==='ESTIMATED')known+=pick.estMinor!
   else return false
  }
 }
 return value.unknownCount===unknown&&value.knownSubtotalMinor===known*input.partySize&&value.empty===(count===0)&&value.estTotalMinor===(unknown||!count?null:known*input.partySize)&&value.estPerPersonMinor===(unknown||!count?null:known)
}
