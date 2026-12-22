/** Shared wallet policy. Preserve stored terminal states and derive admission status from the current event. */
export function effectiveTicketStatus(ticket: {status:string; event:{status?:string;endsAt:string|Date;deletedAt?:string|Date|null}}, now=Date.now()):string {
 if(ticket.status!=='VALID')return ticket.status
 const event=ticket.event
 if(event.deletedAt||event.status==='CANCELLED')return 'CANCELLED'
 if(event.status==='POSTPONED')return 'POSTPONED'
 if(event.status==='ENDED'||new Date(event.endsAt).getTime()<=now)return 'EXPIRED'
 return 'VALID'
}
export const ticketStatusLabel=(status:string)=>status==='CHECKED_IN'?'Used':status.charAt(0)+status.slice(1).toLowerCase().replaceAll('_',' ')
export type TicketFilter={query:string;status:string;year:string;month:string;from:string;to:string}
export const emptyTicketFilter:TicketFilter={query:'',status:'',year:'',month:'',from:'',to:''}
export const ticketFilterStatuses=['VALID','CHECKED_IN','EXPIRED','CANCELLED','POSTPONED','REFUNDED','REVOKED','TRANSFERRED'] as const
const ticketYearNow=new Date().getUTCFullYear()
export const ticketFilterYears=Array.from({length:300},(_,i)=>1900+i).sort((a,b)=>{
 const distance=(year:number)=>year<=ticketYearNow?ticketYearNow-year:year-ticketYearNow+300
 return distance(a)-distance(b)
}).map(year=>({value:String(year),label:String(year)}))
export const ticketFilterMonths=['January','February','March','April','May','June','July','August','September','October','November','December']
 .map((label,i)=>({value:String(i+1).padStart(2,'0'),label}))
export function ticketFilterParams(filter:TicketFilter){return Object.entries(filter).filter(([,v])=>v.trim()).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v.trim())).join('&')}
export function parseTicketFilter(params:URLSearchParams):TicketFilter {
 const f={...emptyTicketFilter}
 for(const key of Object.keys(f) as (keyof TicketFilter)[])f[key]=(params.get(key)||'').trim()
 ticketFilterBounds(f)
 return f
}
/** Dates are UTC calendar dates; the upper bound is exclusive. */
export function ticketFilterBounds(f:TicketFilter){
 if(f.query.length>100||f.status&&!ticketFilterStatuses.some(s=>s===f.status))throw Error('Invalid ticket filter.')
 if(f.year&&!/^(19|20|21)\d{2}$/.test(f.year)||f.month&&!/^(0[1-9]|1[0-2])$/.test(f.month)||f.month&&!f.year)throw Error('Choose a four-digit year before selecting a month (01–12).')
 const parse=(v:string)=>{
  if(!v)return undefined
  const d=new Date(v+'T00:00:00Z')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw Error('Use valid dates in YYYY-MM-DD format.')
  return d.getTime()
 }
 const from=parse(f.from),to=parse(f.to)
 if(from!==undefined&&to!==undefined&&from>to)throw Error('The start date must not be after the end date.')
 const first=f.year?Date.UTC(Number(f.year),f.month?Number(f.month)-1:0,1):undefined
 const last=f.year?Date.UTC(Number(f.year)+(f.month?0:1),f.month?Number(f.month):0,1):undefined
 const lower=Math.max(from??-Infinity,first??-Infinity),upper=Math.min(to===undefined?Infinity:to+86400000,last??Infinity)
 return {gte:Number.isFinite(lower)?new Date(lower):undefined,lt:Number.isFinite(upper)?new Date(upper):undefined}
}
export function matchesTicketFilter(ticket:{status:string;event:{title:string;startsAt:string;endsAt:string;status?:string}},filter:TicketFilter,now=Date.now()){
 const bounds=ticketFilterBounds(filter),start=Date.parse(ticket.event.startsAt)
 return (!filter.query.trim()||ticket.event.title.toLowerCase().includes(filter.query.trim().toLowerCase()))&&(!filter.status||effectiveTicketStatus(ticket,now)===filter.status)&&(!bounds.gte||start>=bounds.gte.getTime())&&(!bounds.lt||start<bounds.lt.getTime())
}
