export type BroadcastEventState={visibility:string;status:string;deletedAt:Date|null;org:{status:string;deletedAt:Date|null}}
export function broadcastEventReadable(event:BroadcastEventState,manager:boolean,admitted:boolean){
 if(event.deletedAt||event.org.deletedAt||event.org.status!=='ACTIVE')return false
 if(manager)return true
 if(!['PUBLISHED','LIVE','ENDED'].includes(event.status))return false
 return event.visibility==='PUBLIC'||event.visibility==='UNLISTED'||(event.visibility==='INVITE_ONLY'&&admitted)
}
export const broadcastMetadataSelect={
 id:true,eventId:true,title:true,description:true,accessPolicy:true,priceMinor:true,replayPriceMinor:true,currency:true,status:true,recordingStatus:true,startedAt:true,endedAt:true,minutesUsed:true,viewerCapacity:true,
 event:{select:{id:true,title:true,slug:true,startsAt:true,endsAt:true,coverImageUrl:true,org:{select:{name:true,slug:true}}}}
} as const
export function liveOrReplay(status:string,recordingStatus:string){return status==='LIVE'||(status==='ENDED'&&recordingStatus==='AVAILABLE')}

/** A persisted entitlement cannot override the broadcast's current access policy. */
export function restrictedEntitlementKind(policy:string,kind:string|null):'STAFF'|'INVITED'|'PURCHASED'|'TICKET'|'DENY'{
 if(!['PAID','TICKET_HOLDERS','INVITED'].includes(policy))return 'DENY'
 if(kind==='ORG_STAFF')return 'STAFF'
 if(policy==='INVITED')return kind==='INVITED'?'INVITED':'DENY'
 if(policy==='PAID'&&kind==='PURCHASED')return 'PURCHASED'
 return kind===null||kind==='TICKET_BENEFIT'?'TICKET':'DENY'
}
