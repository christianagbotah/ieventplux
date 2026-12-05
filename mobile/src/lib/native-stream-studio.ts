export type NativeStudioBroadcast={id:string;title:string;status:string;event:{title:string};providerBound?:boolean;stopState?:'UNBOUND'|'BOUND'|'STOP_PENDING'|'STOPPED'|null;canRequestStop?:boolean}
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
