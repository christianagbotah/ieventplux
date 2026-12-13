import {db} from '../../lib/db'
import {Prisma} from '@prisma/client'
import {errors} from '../api'
import {orgCan} from '../permissions'

/** Grant or revoke an explicit broadcast invitation, not event admission,
 * a paid entitlement, a provider playback token, or an outbound message. */
export async function changeBroadcastInvitation(input:{broadcastId:string;actorId:string;email:unknown;action:unknown}){
 const email=typeof input.email==='string'?input.email.trim().toLowerCase():''
 const action=input.action
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!(action==='GRANT'||action==='REVOKE'))throw errors.badRequest('Enter a registered email address and select grant or revoke.')
 try{return await db.$transaction(async tx=>{
  const broadcast=await tx.liveBroadcast.findUnique({where:{id:input.broadcastId},select:{id:true,status:true,accessPolicy:true,eventId:true,event:{select:{orgId:true,status:true,visibility:true,deletedAt:true,org:{select:{status:true,deletedAt:true}}}}}})
  if(!broadcast||broadcast.event.deletedAt||broadcast.event.org.deletedAt)throw errors.notFound('Broadcast not found.')
  const member=await tx.membership.findFirst({where:{userId:input.actorId,orgId:broadcast.event.orgId,acceptedAt:{not:null}},select:{role:true}})
  if(!member||!orgCan(member.role,'broadcast:manage'))throw errors.forbidden('Broadcast invitation management requires an organizer role.')
  if(broadcast.accessPolicy!=='INVITED')throw errors.conflict('Only invitation-only broadcasts use this control.')
  if(action==='GRANT'&&(broadcast.event.org.status!=='ACTIVE'||!['DRAFT','SCHEDULED','PUBLISHED','LIVE','ENDED'].includes(broadcast.event.status)||!['SCHEDULED','LIVE','ENDED'].includes(broadcast.status)))throw errors.conflict('The event and broadcast must be available for invitations.')
  const target=await tx.user.findUnique({where:{email},select:{id:true,status:true,deletedAt:true,emailVerifiedAt:true}})
  if(!target||action==='GRANT'&&(target.status!=='ACTIVE'||target.deletedAt||!target.emailVerifiedAt))throw errors.badRequest('The account is not eligible for this invitation.')
  if(action==='GRANT'&&broadcast.event.visibility==='INVITE_ONLY'){
   const [rsvp,ticket]=await Promise.all([
    tx.rsvp.findFirst({where:{eventId:broadcast.eventId,userId:target.id,status:'APPROVED'},select:{id:true}}),
    tx.ticket.findFirst({where:{eventId:broadcast.eventId,userId:target.id,status:{in:['VALID','CHECKED_IN']}},select:{id:true}})
   ])
   if(!rsvp&&!ticket)throw errors.badRequest('The account is not eligible for this invitation.')
  }
  const existing=await tx.viewingEntitlement.findUnique({where:{userId_broadcastId:{userId:target.id,broadcastId:broadcast.id}},select:{id:true,kind:true,status:true,expiresAt:true,sourceOrderId:true}})
  if(existing&&(existing.kind!=='INVITED'||existing.sourceOrderId!==null))throw errors.conflict('Existing viewing access cannot be changed by invitation controls.')
  if(action==='GRANT'){
   if(!existing)await tx.viewingEntitlement.create({data:{userId:target.id,broadcastId:broadcast.id,kind:'INVITED',status:'ACTIVE'}})
   else if(existing.status!=='ACTIVE'||existing.expiresAt!==null)await tx.viewingEntitlement.update({where:{id:existing.id},data:{status:'ACTIVE',expiresAt:null}})
   else return {state:'ACTIVE' as const}
  }else{
   if(!existing)throw errors.badRequest('No matching invitation is available.')
   if(existing.status==='REVOKED')return {state:'REVOKED' as const}
   await tx.viewingEntitlement.update({where:{id:existing.id},data:{status:'REVOKED'}})
   await tx.playbackSession.updateMany({where:{broadcastId:broadcast.id,userId:target.id,revokedAt:null},data:{revokedAt:new Date()}})
  }
  // Audit and entitlement change commit together. Never store the supplied email.
  await tx.auditLog.create({data:{actorUserId:input.actorId,actorLabel:'Organizer',entityType:'LiveBroadcast',entityId:broadcast.id,action:action==='GRANT'?'broadcast.invitation_granted':'broadcast.invitation_revoked',before:existing?JSON.stringify({state:existing.status}):null,after:JSON.stringify({userId:target.id,state:action==='GRANT'?'ACTIVE':'REVOKED'})}})
  return {state:action==='GRANT'?'ACTIVE' as const:'REVOKED' as const}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 catch(e){if(e&&typeof e==='object'&&'code'in e&&(e.code==='P2034'||e.code==='P2002'))throw errors.conflict('Invitation changed. Refresh and retry.');throw e}
}
