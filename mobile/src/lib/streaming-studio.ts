export type StopState='UNBOUND'|'BOUND'|'STOP_PENDING'|'STOPPED'
export type StudioRow={id:string;title:string;status:string;event:{title:string};providerBound:boolean;stopState:StopState|null;canRequestStop:boolean}
function record(x:unknown):Record<string,unknown>|null{return x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null}
/** Fail closed on older servers or invalid projection. Copy only safe fields. */
export function parseStudioRows(value:unknown):StudioRow[]{
 const data=record(value)
 if(!data||!Array.isArray(data.items)||data.items.length>40)throw Error('Streaming controls are not available on this server.')
 return data.items.map(raw=>{
  const r=record(raw),e=record(r?.event)
  if(!r||!e||typeof r.id!=='string'||!r.id||typeof r.title!=='string'||typeof r.status!=='string'||typeof e.title!=='string'||typeof r.providerBound!=='boolean'||typeof r.canRequestStop!=='boolean')throw Error('Streaming status could not be verified. Refresh.')
  const state=r.stopState
  if(r.providerBound?!['UNBOUND','BOUND','STOP_PENDING','STOPPED'].includes(String(state)):state!==null)throw Error('Streaming status could not be verified. Refresh.')
  return {id:r.id,title:r.title,status:r.status,event:{title:e.title},providerBound:r.providerBound,stopState:state as StopState|null,canRequestStop:r.providerBound&&r.canRequestStop&&(state==='BOUND'||state==='UNBOUND')}
 })
}
export function stopAcknowledgement(value:unknown):'STOP_PENDING'|'STOPPED'{
 const r=record(value)
 if(r?.state==='STOP_PENDING'||r?.state==='STOPPED')return r.state
 throw Error('Stop request not confirmed. Refresh before retrying.')
}
export function stopLabel(row:StudioRow){
 if(!row.providerBound)return 'Scheduled / simulated only'
 return row.stopState==='STOPPED'?'Provider disconnected':row.stopState==='STOP_PENDING'?'Stop pending verification':row.stopState==='UNBOUND'?'Input reconciliation required':'Provider input bound'
}
