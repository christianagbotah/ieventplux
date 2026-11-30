/** Paid campaigns are not certified for collection or settlement.
 * Do not replace this gate with an environment toggle without independent
 * provider, delivery-proof, funding and ledger acceptance.
 */
export const PAID_PROMOTIONS_CERTIFIED=false
export type CampaignBudget={status:string;startsAt:Date;endsAt:Date;spentMinor:number;budgetMinor:number;cpmMinor:number}
export function promotionCharge(c:CampaignBudget,kind:string,now:Date){
 if(c.status!=='RUNNING')return {amount:0,reason:'not_running'}
 if(!Number.isFinite(c.startsAt.getTime())||!Number.isFinite(c.endsAt.getTime())||c.startsAt>now||c.endsAt<=now)return {amount:0,reason:'outside_schedule'}
 if(![c.spentMinor,c.budgetMinor,c.cpmMinor].every(n=>Number.isSafeInteger(n)&&n>=0)||c.spentMinor>c.budgetMinor||c.cpmMinor===0)return {amount:0,reason:'invalid_budget'}
 if(kind!=='IMPRESSION')return {amount:0}
 const amount=Math.ceil(c.cpmMinor/1000)
 return amount>c.budgetMinor-c.spentMinor?{amount:0,reason:'budget_exhausted'}:{amount}
}
export function validPromotionMoney(n:unknown,min:number):n is number{return typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=2147483647}
