import type {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {errors} from './api'
import {orgCan} from './permissions'
import {broadcastEventReadable} from './broadcast-read-policy'

export async function requireReadableBroadcast(id:string,userId?:string|null,client:Prisma.TransactionClient=db){
 const row=await client.liveBroadcast.findUnique({where:{id},select:{id:true,eventId:true,status:true,recordingStatus:true,accessPolicy:true,priceMinor:true,event:{select:{id:true,orgId:true,status:true,visibility:true,deletedAt:true,org:{select:{status:true,deletedAt:true}}}}}})
 if(!row)throw errors.notFound('Broadcast not found.')
 const member=userId?await client.membership.findFirst({where:{userId,orgId:row.event.orgId,acceptedAt:{not:null}},select:{role:true}}):null
 const manager=Boolean(member&&orgCan(member.role,'broadcast:manage'))
 let admitted=false
 if(userId&&!manager&&row.event.visibility==='INVITE_ONLY'){
  const [rsvp,ticket]=await Promise.all([
   client.rsvp.findFirst({where:{eventId:row.eventId,userId,status:'APPROVED'},select:{id:true}}),
   client.ticket.findFirst({where:{eventId:row.eventId,userId,status:{in:['VALID','CHECKED_IN']}},select:{id:true}})
  ])
  admitted=Boolean(rsvp||ticket)
 }
 if(!broadcastEventReadable(row.event,manager,admitted))throw errors.notFound('Broadcast not found.')
 return {row,manager}
}
type ViewerBroadcast={id:string;eventId:string;accessPolicy:string;event:{orgId:string;status:string}}
export async function currentViewerAccess(row:ViewerBroadcast,userId:string,client:Prisma.TransactionClient=db){
 if(!['PUBLISHED','LIVE','ENDED'].includes(row.event.status))return false
 if(row.accessPolicy==='FREE')return true
 if(!['PAID','TICKET_HOLDERS','INVITED'].includes(row.accessPolicy))return false
 const direct=await client.viewingEntitlement.findUnique({where:{userId_broadcastId:{userId,broadcastId:row.id}},select:{kind:true,status:true,expiresAt:true}})
 if(direct&&(direct.status!=='ACTIVE'||(direct.expiresAt&&direct.expiresAt<=new Date())))return false
 if(direct?.kind==='ORG_STAFF'){const member=await client.membership.findFirst({where:{userId,orgId:row.event.orgId,acceptedAt:{not:null}},select:{role:true}});return Boolean(member&&orgCan(member.role,'broadcast:manage'))}
 if(direct&&direct.kind!=='TICKET_BENEFIT')return ['PURCHASED','INVITED'].includes(direct.kind)
 if(!['PAID','TICKET_HOLDERS'].includes(row.accessPolicy))return false
 return Boolean(await client.ticket.findFirst({where:{userId,eventId:row.eventId,status:{in:['VALID','CHECKED_IN']},ticketType:{OR:[{includesVirtualAccess:true},{kind:{in:['VIRTUAL','HYBRID']}}]}},select:{id:true}}))
}
