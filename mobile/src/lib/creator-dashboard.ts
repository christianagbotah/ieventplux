const object=(value:unknown)=>typeof value==='object'&&value!==null&&!Array.isArray(value)?value as Record<string,unknown>:null
const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null
const FINANCE_ROLES=new Set(['OWNER','ADMIN','FINANCE','ANALYST'])

export function creatorDashboardSummary(data:unknown,role:string){
 const overview=object(data),counts=object(overview?.counts)
 const followers=count(counts?.followers),published=count(counts?.published),drafts=count(counts?.draft),live=count(counts?.live)
 if(followers===null||published===null||drafts===null||live===null)return null
 return {followers,published,drafts,live,tickets:count(counts?.ticketsSold),
  grossSalesMinor:FINANCE_ROLES.has(role)?count(object(overview?.finance)?.grossSalesMinor):null}
}
