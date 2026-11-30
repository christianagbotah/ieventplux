/** Shared event-detail/subresource read gate. Staff retain preview for a
 * suspended organization so they can correct issues; outsiders do not. */
export const PUBLIC_EVENT_STATES=['PUBLISHED','LIVE','ENDED','POSTPONED','CANCELLED'] as const
type EventState={status:string;deletedAt:Date|null;org:{status:string;deletedAt:Date|null}}
export function eventContentReadable(event:EventState,acceptedMember:boolean):boolean{
 if(event.deletedAt||event.org.deletedAt)return false
 if(acceptedMember)return true
 return event.org.status==='ACTIVE'&&PUBLIC_EVENT_STATES.some(s=>s===event.status)
}
