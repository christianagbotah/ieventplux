export type NativeStudioBroadcast={id:string;title:string;status:string;accessPolicy?:string;event:{title:string};providerBound?:boolean;stopState?:'UNBOUND'|'BOUND'|'STOP_PENDING'|'STOPPED'|null;canRequestStop?:boolean}
export type NativeStudioPage={items:NativeStudioBroadcast[];page?:number;pageSize?:number;hasMore?:boolean}
// Older deployed servers only return items. Never infer that a full first
// page proves there are more rows, or let a stale server repeat page one.
function studioRecord(value:unknown):Record<string,unknown>|null{
 return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null
}
export function nativeStudioPage(value:unknown,requested:number){
 const page=studioRecord(value)
 if(!Number.isSafeInteger(requested)||requested<1||!page||!Array.isArray(page.items)||page.items.length>50)throw Error('Broadcast list unavailable.')
 const ids=new Set<string>()
 const items:NativeStudioBroadcast[]=page.items.map((raw:unknown)=>{
  const row=studioRecord(raw),event=studioRecord(row?.event)
  if(!row||!event||typeof row.id!=='string'||!row.id.trim()||ids.has(row.id)||typeof row.title!=='string'||typeof row.status!=='string'||typeof event.title!=='string')throw Error('Broadcast status could not be verified. Refresh the studio.')
  ids.add(row.id)
  if(row.accessPolicy!==undefined&&(typeof row.accessPolicy!=='string'||!['FREE','PAID','TICKET_HOLDERS','INVITED'].includes(row.accessPolicy)))throw Error('Broadcast access policy could not be verified.')
  if((row.providerBound!==undefined&&typeof row.providerBound!=='boolean')||(row.canRequestStop!==undefined&&typeof row.canRequestStop!=='boolean')||(row.stopState!==undefined&&row.stopState!==null&&(typeof row.stopState!=='string'||!['UNBOUND','BOUND','STOP_PENDING','STOPPED'].includes(row.stopState))))throw Error('Broadcast status could not be verified. Refresh the studio.')
  // Copy only the display projection. Older servers lacking stop evidence
  // remain readable but can never enable stop controls.
  return {id:row.id,title:row.title,status:row.status,event:{title:event.title},
   ...(typeof row.accessPolicy==='string'?{accessPolicy:row.accessPolicy}:{}),
   ...(typeof row.providerBound==='boolean'?{providerBound:row.providerBound}:{}),
   ...(row.stopState!==undefined?{stopState:row.stopState as NativeStudioBroadcast['stopState']}:{}),
   ...(typeof row.canRequestStop==='boolean'?{canRequestStop:row.canRequestStop}:{})}
 })
 if(page.page===undefined&&requested===1&&page.hasMore===undefined)return {items,page:1,hasMore:false,paginationAvailable:false}
 if(page.page!==requested||typeof page.hasMore!=='boolean'||(page.hasMore&&items.length===0))throw Error('Broadcast page not confirmed. Refresh the studio.')
 if(page.pageSize!==undefined&&(typeof page.pageSize!=='number'||!Number.isSafeInteger(page.pageSize)||page.pageSize<1||page.pageSize>50||items.length>page.pageSize))throw Error('Broadcast page not confirmed. Refresh the studio.')
 return {items,page:requested,hasMore:page.hasMore,paginationAvailable:true}
}
export function canRequestNativeStreamStop(row:NativeStudioBroadcast):boolean{
 return row.providerBound===true&&row.canRequestStop===true&&(row.stopState==='BOUND'||row.stopState==='UNBOUND')
}
export function nativeStreamStatus(row:NativeStudioBroadcast):string{
 if(row.providerBound===false&&row.stopState===null)return 'Scheduled / simulated metadata · '+row.status
 if(row.providerBound!==true)return 'Provider status unavailable · refresh after server update'
 switch(row.stopState){
  case 'STOPPED':return 'Provider disconnection verified'
  case 'STOP_PENDING':return 'Stop requested · awaiting verification'
  case 'BOUND':return 'Provider bound · live status not verified'
  case 'UNBOUND':return 'Provider identity not confirmed'
  default:return 'Provider status unavailable · refresh after server update'
 }
}
export function nativeStreamStopNotice(state:unknown):string{
 if(state==='STOPPED')return 'Provider disconnection verified.'
 if(state==='STOP_PENDING')return 'Stop requested. Provider disconnection is not yet verified.'
 throw Error('Stop confirmation unavailable. Refresh before retrying.')
}

export const STUDIO_ACCESS_POLICIES=['FREE','PAID','TICKET_HOLDERS','INVITED'] as const
export type StudioAccessPolicy=typeof STUDIO_ACCESS_POLICIES[number]
export type StudioScheduleDraft={eventId:string;title:string;accessPolicy:StudioAccessPolicy;capacity:string;price:string;replayPrice:string}
export const BLANK_STUDIO_SCHEDULE:StudioScheduleDraft={eventId:'',title:'',accessPolicy:'FREE',capacity:'500',price:'',replayPrice:''}
export function canScheduleNativeBroadcast(status:string){return ['DRAFT','SCHEDULED','PUBLISHED','LIVE'].includes(status)}
function minorPrice(value:string){
 if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim()))return null
 const amount=Math.round(Number(value.trim())*100)
 return Number.isSafeInteger(amount)&&amount>=100&&amount<=2147483647?amount:null
}
export function nativeSchedulePayload(draft:StudioScheduleDraft,events:{id:string;status:string}[],owner:string){
 if(!owner||!events.some(e=>e.id===draft.eventId&&canScheduleNativeBroadcast(e.status)))throw Error('Choose an eligible organization event.')
 const title=draft.title.trim()
 if(!title||title.length>140)throw Error('Enter a broadcast title of up to 140 characters.')
 if(!STUDIO_ACCESS_POLICIES.includes(draft.accessPolicy))throw Error('Choose an access policy.')
 const capacity=/^\d{2,5}$/.test(draft.capacity)?Number(draft.capacity):NaN
 if(!Number.isSafeInteger(capacity)||capacity<50||capacity>20000)throw Error('Enter a whole viewer capacity from 50 to 20,000.')
 const paid=draft.accessPolicy==='PAID',price=paid?minorPrice(draft.price):null,replay=paid&&draft.replayPrice.trim()?minorPrice(draft.replayPrice):null
 if(paid&&(price===null||(draft.replayPrice.trim()&&replay===null)))throw Error('Paid pass and optional replay price must be at least GH₵1.00.')
 return {expectedUserId:owner,eventId:draft.eventId,title,accessPolicy:draft.accessPolicy,viewerCapacity:capacity,...(paid?{priceMinor:price,...(replay!==null?{replayPriceMinor:replay}:{})}:{})}
}
export function nativeScheduleAcknowledged(value:unknown,eventId:string){
 if(!value||typeof value!=='object')return false
 const result=value as {broadcast?:{id?:unknown;eventId?:unknown;status?:unknown}}
 return typeof result.broadcast?.id==='string'&&result.broadcast.id.length>0&&result.broadcast.eventId===eventId&&result.broadcast.status==='SCHEDULED'
}
