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
  // The inbox notification commits with the grant and is delivered only to
  // the invited account. A repeated active grant returns above without a duplicate.
  if(action==='GRANT')await tx.notification.create({data:{userId:target.id,type:'BROADCAST_INVITATION',title:'Broadcast invitation',body:'An organizer has granted you viewing access. Open the broadcast to check its availability and event admission requirements.',link:'#/broadcast/'+broadcast.id}})
  // Audit and entitlement change commit together. Never store the supplied email.
  await tx.auditLog.create({data:{actorUserId:input.actorId,actorLabel:'Organizer',entityType:'LiveBroadcast',entityId:broadcast.id,action:action==='GRANT'?'broadcast.invitation_granted':'broadcast.invitation_revoked',before:existing?JSON.stringify({state:existing.status}):null,after:JSON.stringify({userId:target.id,state:action==='GRANT'?'ACTIVE':'REVOKED'})}})
  return {state:action==='GRANT'?'ACTIVE' as const:'REVOKED' as const}
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 catch(e){if(e&&typeof e==='object'&&'code'in e&&(e.code==='P2034'||e.code==='P2002'))throw errors.conflict('Invitation changed. Refresh and retry.');throw e}
}

/** Private roster, bounded and ordered deterministically. A broadcast manager
 * sees only invitation entitlements for this exact broadcast, never paid orders,
 * private provider data, phone numbers, or unrelated registered accounts. */
export async function listBroadcastInvitations(input:{broadcastId:string;actorId:string;page:number}){
 if(!Number.isSafeInteger(input.page)||input.page<1||input.page>10000)throw errors.badRequest('Invalid invitation page.')
 const pageSize=20
 return db.$transaction(async tx=>{
  const broadcast=await tx.liveBroadcast.findUnique({where:{id:input.broadcastId},select:{accessPolicy:true,event:{select:{orgId:true,deletedAt:true,org:{select:{deletedAt:true}}}}}})
  if(!broadcast||broadcast.event.deletedAt||broadcast.event.org.deletedAt)throw errors.notFound('Broadcast not found.')
  const member=await tx.membership.findFirst({where:{userId:input.actorId,orgId:broadcast.event.orgId,acceptedAt:{not:null}},select:{role:true}})
  if(!member||!orgCan(member.role,'broadcast:manage'))throw errors.forbidden('Broadcast invitation management requires an organizer role.')
  if(broadcast.accessPolicy!=='INVITED')throw errors.conflict('Only invitation-only broadcasts use this control.')
  const rows=await tx.viewingEntitlement.findMany({where:{broadcastId:input.broadcastId,kind:'INVITED',sourceOrderId:null},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(input.page-1)*pageSize,take:pageSize+1,select:{id:true,status:true,expiresAt:true,user:{select:{displayName:true,email:true,status:true,deletedAt:true,emailVerifiedAt:true}}}})
  const now=Date.now()
  return {page:input.page,pageSize,hasMore:rows.length>pageSize,items:rows.slice(0,pageSize).map(row=>({id:row.id,displayName:row.user.displayName,email:row.user.email,state:row.status==='REVOKED'?'REVOKED':row.status==='ACTIVE'&&(!row.expiresAt||row.expiresAt.getTime()>now)?'ACTIVE':'EXPIRED',accountEligible:row.user.status==='ACTIVE'&&!row.user.deletedAt&&!!row.user.emailVerifiedAt}))}
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}
