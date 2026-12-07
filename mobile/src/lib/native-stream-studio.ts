export type NativeStudioBroadcast={id:string;title:string;status:string;event:{title:string};providerBound?:boolean;stopState?:'UNBOUND'|'BOUND'|'STOP_PENDING'|'STOPPED'|null;canRequestStop?:boolean}
export type NativeStudioPage={items:NativeStudioBroadcast[];page?:number;pageSize?:number;hasMore?:boolean}
// Older deployed servers only return items. Never infer that a full first
// page proves there are more rows, or let a stale server repeat page one.
export function nativeStudioPage(value:NativeStudioPage,requested:number){
 if(!Array.isArray(value.items))throw Error('Broadcast list unavailable.')
 if(value.page===undefined&&requested===1)return {items:value.items,page:1,hasMore:false,paginationAvailable:false}
 if(value.page!==requested||typeof value.hasMore!=='boolean')throw Error('Broadcast page not confirmed. Refresh the studio.')
 return {items:value.items,page:requested,hasMore:value.hasMore,paginationAvailable:true}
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
