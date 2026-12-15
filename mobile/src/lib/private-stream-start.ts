export type PrivateStartStatus={available:true;state:'DISABLED'|'START_PENDING'|'INPUT_ENABLED'|'STOP_PENDING'|'STOPPED'|'RECONCILIATION_REQUIRED';canStart:boolean;deadline:string|null}
export function privateStartStatus(value:unknown):PrivateStartStatus|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null
 const r=value as Partial<PrivateStartStatus>
 if(r.available!==true||typeof r.canStart!=='boolean'||!['DISABLED','START_PENDING','INPUT_ENABLED','STOP_PENDING','STOPPED','RECONCILIATION_REQUIRED'].includes(r.state??''))return null
 if(r.canStart&&r.state!=='DISABLED')return null
 if(r.deadline!==null&&(typeof r.deadline!=='string'||!Number.isFinite(Date.parse(r.deadline))||!['INPUT_ENABLED','START_PENDING'].includes(r.state??'')))return null
 if(r.state==='INPUT_ENABLED'&&r.deadline===null)return null
 return r as PrivateStartStatus
}
export function privateStartNotice(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Start not confirmed.')
 const r=value as Record<string,unknown>
 if(r.publicBroadcastEnabled!==false)throw Error('Start not confirmed.')
 if(r.state==='STOP_PENDING')return 'Start uncertain; shutdown requested. Refresh and verify disconnection.'
 if(r.state==='INPUT_ENABLED'&&typeof r.deadline==='string'&&Number.isFinite(Date.parse(r.deadline)))return 'Private input enabled. Encoder connection and media are not yet verified.'
 throw Error('Start not confirmed.')
}
export function privateStartLabel(state:PrivateStartStatus['state']){
 return {DISABLED:'Private input disabled',START_PENDING:'Start awaiting verification',INPUT_ENABLED:'Private input enabled',STOP_PENDING:'Shutdown awaiting verification',STOPPED:'Provider disconnected',RECONCILIATION_REQUIRED:'Independent reconciliation required'}[state]
}
