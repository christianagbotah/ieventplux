type Ticket={priceMinor:number;currency:string;quota:number;soldCount:number;reservedCount:number;perBuyerLimit:number;saleStartsAt:Date|null;saleEndsAt:Date|null}
export function plannerTicketEstimate(tickets:readonly Ticket[],partySize:number,now:Date){
 const eligible=tickets.filter(t=>Number.isSafeInteger(t.priceMinor)&&t.priceMinor>=0&&t.currency==='GHS'&&t.perBuyerLimit>=partySize&&(!t.saleStartsAt||t.saleStartsAt<=now)&&(!t.saleEndsAt||t.saleEndsAt>now)&&(t.quota<=0||t.quota-t.soldCount-t.reservedCount>=partySize))
 const cheapest=eligible.length?Math.min(...eligible.map(t=>t.priceMinor)):null
 return {estMinor:cheapest,availability:cheapest===null?'UNCONFIRMED' as const:'ESTIMATED' as const,soldTotal:tickets.reduce((n,t)=>n+Math.max(0,t.soldCount),0)}
}
export function plannerCost(picks:readonly {estMinor:number|null}[],partySize:number){
 const complete=picks.length>0&&picks.every(p=>p.estMinor!==null&&Number.isSafeInteger(p.estMinor)&&p.estMinor>=0)
 const knownSubtotalMinor=picks.reduce((sum,p)=>sum+(p.estMinor??0),0)*partySize
 return {estPerPersonMinor:complete?knownSubtotalMinor/partySize:null,estTotalMinor:complete?knownSubtotalMinor:null,knownSubtotalMinor,unknownCount:picks.filter(p=>p.estMinor===null).length}
}
export function ghanaPlannerWindow(kind:string,now:Date){
 if(kind==='NEXT_7_DAYS')return {start:now,end:new Date(now.getTime()+7*86400000),label:'The next 7 days'}
 const start=new Date(now);const day=start.getUTCDay()
 const shift=day===0?-1:(6-day+7)%7
 start.setUTCDate(start.getUTCDate()+shift+(kind==='NEXT_WEEKEND'?7:0));start.setUTCHours(0,0,0,0)
 return {start,end:new Date(start.getTime()+2*86400000),label:kind==='NEXT_WEEKEND'?'Next weekend':'This weekend'}
}
