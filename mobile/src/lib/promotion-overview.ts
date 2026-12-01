export type PromotionRow={id:string;name:string;status:string;budgetMinor:number;spentMinor:number;cpmMinor:number;startsAt:string;endsAt:string;event:{id:string;title:string};metrics:{impressions:number;clicks:number;conversions:number;uniqueUsers:number;ctr:string}}
export type PromotionOverview={items:PromotionRow[];total:number;page:number;pageSize:number;hasMore:boolean;paidPromotionsAvailable:boolean}
export function promotionStatus(row:PromotionRow,available:boolean,now=Date.now()){
 if(row.status==='RUNNING'&&!available)return 'Recorded running · delivery disabled'
 if(row.status==='RUNNING'&&Date.parse(row.endsAt)<=now)return 'Recorded running · schedule ended'
 return row.status.replaceAll('_',' ').toLowerCase().replace(/^./,s=>s.toUpperCase())
}
export function promotionSpend(row:Pick<PromotionRow,'budgetMinor'|'spentMinor'>){
 if(!Number.isSafeInteger(row.budgetMinor)||!Number.isSafeInteger(row.spentMinor)||row.budgetMinor<0||row.spentMinor<0||row.spentMinor>row.budgetMinor)return null
 return {remainingMinor:row.budgetMinor-row.spentMinor,percent:row.budgetMinor===0?0:row.spentMinor/row.budgetMinor*100}
}
