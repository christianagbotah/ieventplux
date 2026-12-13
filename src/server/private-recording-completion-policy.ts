/** A completed private encoder test must never require publishing or ending
 * the customer-facing broadcast. Explicit operator scope is mandatory. */
export function privateRecordingScope(env:Record<string,string|undefined>,broadcastId:string,userId:string){
 return env.IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED==='yes'&&env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED==='yes'&&env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID===broadcastId&&env.IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID===userId
}
export function privateRecordingEligible(row:{ownerId:string;state:string;inputId:string|null;stopRequestedAt:Date|null;startRequestedAt:Date|null;startDeadlineAt:Date|null;broadcast:{status:string;accessPolicy:string;event:{status:string;deletedAt:Date|null;org:{ownerId:string;status:string;deletedAt:Date|null}}}},userId:string){
 const e=row.broadcast.event
 return row.ownerId===userId&&row.state==='STOPPED'&&!!row.inputId&&!!row.stopRequestedAt&&!!row.startRequestedAt&&!!row.startDeadlineAt&&row.startDeadlineAt>row.startRequestedAt&&row.broadcast.status==='SCHEDULED'&&row.broadcast.accessPolicy==='FREE'&&['PUBLISHED','LIVE'].includes(e.status)&&!e.deletedAt&&e.org.ownerId===userId&&e.org.status==='ACTIVE'&&!e.org.deletedAt
}
