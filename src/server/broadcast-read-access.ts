import {db} from '@/lib/db'
import {errors} from './api'
import {membershipFor,orgCan} from './permissions'
import {broadcastEventReadable} from './broadcast-read-policy'

export async function requireReadableBroadcast(id:string,userId?:string|null){
 const row=await db.liveBroadcast.findUnique({where:{id},select:{id:true,eventId:true,status:true,recordingStatus:true,accessPolicy:true,priceMinor:true,event:{select:{id:true,orgId:true,status:true,visibility:true,deletedAt:true,org:{select:{status:true,deletedAt:true}}}}}})
 if(!row)throw errors.notFound('Broadcast not found.')
 const member=userId?await membershipFor(userId,row.event.orgId):null
 const manager=Boolean(member&&orgCan(member.role,'broadcast:manage'))
 let admitted=false
 if(userId&&!manager&&row.event.visibility==='INVITE_ONLY'){
  const [rsvp,ticket]=await Promise.all([
   db.rsvp.findFirst({where:{eventId:row.eventId,userId,status:'APPROVED'},select:{id:true}}),
   db.ticket.findFirst({where:{eventId:row.eventId,userId,status:{in:['VALID','CHECKED_IN']}},select:{id:true}})
  ])
  admitted=Boolean(rsvp||ticket)
 }
 if(!broadcastEventReadable(row.event,manager,admitted))throw errors.notFound('Broadcast not found.')
 return {row,manager}
}
type ViewerBroadcast={id:string;eventId:string;accessPolicy:string;event:{orgId:string;status:string}}
export async function currentViewerAccess(row:ViewerBroadcast,userId:string){
 if(!['PUBLISHED','LIVE','ENDED'].includes(row.event.status))return false
 if(row.accessPolicy==='FREE')return true
 if(!['PAID','TICKET_HOLDERS','INVITED'].includes(row.accessPolicy))return false
 const direct=await db.viewingEntitlement.findUnique({where:{userId_broadcastId:{userId,broadcastId:row.id}},select:{kind:true,status:true,expiresAt:true}})
 if(direct&&(direct.status!=='ACTIVE'||(direct.expiresAt&&direct.expiresAt<=new Date())))return false
 if(direct?.kind==='ORG_STAFF'){const member=await membershipFor(userId,row.event.orgId);return Boolean(member&&orgCan(member.role,'broadcast:manage'))}
 if(direct&&direct.kind!=='TICKET_BENEFIT')return ['PURCHASED','INVITED'].includes(direct.kind)
 if(!['PAID','TICKET_HOLDERS'].includes(row.accessPolicy))return false
 return Boolean(await db.ticket.findFirst({where:{userId,eventId:row.eventId,status:{in:['VALID','CHECKED_IN']},ticketType:{OR:[{includesVirtualAccess:true},{kind:{in:['VIRTUAL','HYBRID']}}]}},select:{id:true}}))
}
