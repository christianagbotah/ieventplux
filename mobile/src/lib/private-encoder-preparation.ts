type State='UNPREPARED'|'DISABLED'|'RECONCILIATION_REQUIRED'
export type PrivateEncoderStatus={state:State;canProvision:boolean}

export function privateEncoderStatus(raw:unknown):PrivateEncoderStatus|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const r=raw as Record<string,unknown>
 const {state,canProvision}=r
 if(r.available!==true||typeof canProvision!=='boolean'||typeof r.canReveal!=='boolean'||
  (state!=='UNPREPARED'&&state!=='DISABLED'&&state!=='RECONCILIATION_REQUIRED')||
  (canProvision&&state!=='UNPREPARED')||(r.canReveal&&state!=='DISABLED'))return null
 // Deliberately never retain credentials, provider identifiers or a reveal action.
 return {state,canProvision}
}
export function privateEncoderPrepareBody(owner:string){
 return {action:'PROVISION',expectedUserId:owner,acknowledgePrivateTest:true} as const
}
export function privateEncoderPreparationResult(raw:unknown){
 if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
  const r=raw as Record<string,unknown>
  if(r.publicBroadcastEnabled===false){
   if(r.state==='DISABLED')return 'PREPARED'
   if(r.state==='UNKNOWN')return 'NEEDS_REVIEW'
  }
 }
 throw Error('Private input preparation not confirmed.')
}
