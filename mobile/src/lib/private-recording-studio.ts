export type PrivateRecordingStatus={available:true;state:'AWAITING_RECORDING'|'RECORDING_VERIFIED'|'RECONCILIATION_REQUIRED';canVerify:boolean}
export function privateRecordingStatus(raw:unknown):PrivateRecordingStatus|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const r=raw as Partial<PrivateRecordingStatus>
 if(r.available!==true||typeof r.canVerify!=='boolean'||!['AWAITING_RECORDING','RECORDING_VERIFIED','RECONCILIATION_REQUIRED'].includes(r.state??'')||(r.canVerify&&r.state!=='AWAITING_RECORDING'))return null
 return {available:true,state:r.state!,canVerify:r.canVerify}
}
export function privateRecordingVerified(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false
 const r=raw as Record<string,unknown>
 return r.state==='RECORDING_VERIFIED'&&r.publicReplayEnabled===false
}
export function privateRecordingLabel(state:PrivateRecordingStatus['state']){
 return {AWAITING_RECORDING:'Awaiting independent recording verification',RECORDING_VERIFIED:'Private recording verified',RECONCILIATION_REQUIRED:'Recording requires independent reconciliation'}[state]
}
