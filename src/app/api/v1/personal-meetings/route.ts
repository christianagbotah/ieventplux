import {NextRequest} from 'next/server'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {errors,handle,jsonOk,rateLimit,readJson,requireUser} from '@/server/api'
import {personalAdmission,personalSchedule,personalMeetingDraft,personalMeetingId,validPersonalInvite,PERSONAL_INVITE_TTL_MS} from '@/server/personal-meeting-policy'
import {personalMeetingAccess,personalMeetingEnabled,personalMeetingPublic,personalMeetingSelect} from '@/server/personal-meeting-service'
import {parseMeetingDirectory,meetingDirectoryCursor,literalMeetingSearch} from '@/server/personal-meeting-directory'
import {publishNotification} from '@/server/services/notify'
import {createMeetingSfuToken,closeMeetingSfuRoom,evictMeetingSfuParticipant} from '@/server/meeting-sfu-service'
const headers={'Cache-Control':'private, no-store'}
const digest=(code:string)=>createHash('sha256').update(code).digest('hex')
const requireEnabled=()=>{if(!personalMeetingEnabled())throw errors.unavailable('PERSONAL_MEETINGS_NOT_READY','Personal meetings are not available yet.')}
export async function GET(req:NextRequest){return handle(async()=>{
 const user=await requireUser();const expected=req.nextUrl.searchParams.get('expectedUserId');if(expected!==null&&expected!==user.id)throw errors.conflict('The signed-in account changed.');await rateLimit(req,'personal-meeting-read',90,60_000)
 const id=req.nextUrl.searchParams.get('id')
 if(!personalMeetingEnabled()){if(id)requireEnabled();return jsonOk({enabled:false,items:[],nextCursor:null},{headers})}
 if(id){if(!personalMeetingId(id))throw errors.notFound('Meeting unavailable.');const {meeting,access}=await personalMeetingAccess(id,user.id);if(req.nextUrl.searchParams.get('waiting')==='1'){if(!access.canManage)throw errors.forbidden('Only the host can review waiting guests.');const items=meeting.waitingRoom&&meeting.status!=='ENDED'?await db.personalMeetingMember.findMany({where:{meetingId:id,status:'ADMITTED',waitingStatus:'PENDING',user:{status:'ACTIVE',deletedAt:null}},select:{user:{select:{id:true,displayName:true}}},take:100,orderBy:{createdAt:'asc'}}):[];return jsonOk({items:items.map(x=>x.user)},{headers})}return jsonOk({meeting:personalMeetingPublic(meeting),access},{headers})}
 const blocks=await db.userBlock.findMany({where:{OR:[{blockerId:user.id},{blockedId:user.id}]},select:{blockerId:true,blockedId:true}})
 const blocked=blocks.map(b=>b.blockerId===user.id?b.blockedId:b.blockerId)
 const page=parseMeetingDirectory(req.nextUrl.searchParams);if(!page)throw errors.badRequest('Invalid meeting search or page.')
 const filters:Prisma.PersonalMeetingWhereInput[]=[{OR:[{hostId:user.id},{visibility:'PUBLIC',OR:[{status:'LIVE'},{status:'SCHEDULED',scheduledAt:{not:null}}]},{members:{some:{userId:user.id,status:'ADMITTED'}},status:{not:'ENDED'}}]},{members:{none:{userId:user.id,status:'BANNED'}}}]
 if(page.q){const contains=literalMeetingSearch(page.q);filters.push({OR:[{title:{contains,mode:'insensitive'}},{host:{displayName:{contains,mode:'insensitive'}}}]})}
 if(page.cursor){const {createdAt,id}=page.cursor;filters.push({OR:[{createdAt:{lt:createdAt}},{createdAt,id:{lt:id}}]})}
 const rows=await db.personalMeeting.findMany({where:{host:{status:'ACTIVE',deletedAt:null},hostId:{notIn:blocked},AND:filters},select:personalMeetingSelect,orderBy:[{createdAt:'desc'},{id:'desc'}],take:page.limit+1})
 const items=rows.slice(0,page.limit);return jsonOk({enabled:true,items:items.map(personalMeetingPublic),nextCursor:rows.length>page.limit?meetingDirectoryCursor(items[items.length-1]!):null},{headers})
})}
export async function POST(req:NextRequest){return handle(async()=>{
 const user=await requireUser();requireEnabled();await rateLimit(req,'personal-meeting-write',30,60_000)
 const body=await readJson<Record<string,unknown>>(req)
 if(!body||body.expectedUserId!==user.id)throw errors.conflict('The signed-in account changed.')
 if(body.action==='create'){
  const draft=personalMeetingDraft(body);if(!draft)throw errors.badRequest('Enter a meeting title, privacy and voice/video type.')
  await rateLimit(req,'personal-meeting-create',6,60_000)
  const schedule=personalSchedule(body);if(!schedule)throw errors.badRequest('Choose a valid future date, 15–480 minute duration, and 1–12 weekly occurrences.')
  const seriesId=schedule.dates.length>1?randomUUID():null
  const rows=await db.$transaction(schedule.dates.map(scheduledAt=>db.personalMeeting.create({data:{...draft,id:'personal-'+randomUUID(),hostId:user.id,scheduledAt,seriesId,durationMinutes:schedule.durationMinutes,waitingRoom:schedule.waitingRoom},select:personalMeetingSelect})))
  return jsonOk({meeting:personalMeetingPublic(rows[0]!),meetings:rows.map(personalMeetingPublic)},{headers})
 }
 if(body.action==='redeem'){
  if(!validPersonalInvite(body.code))throw errors.badRequest('Invalid invitation.')
  const code=digest(body.code)
  const meeting=await db.$transaction(async tx=>{
   const invite=await tx.personalMeetingInvite.findUnique({where:{tokenHash:code},include:{meeting:{select:personalMeetingSelect}}})
   const now=new Date();if(!invite||invite.revokedAt||invite.expiresAt<=now||invite.meeting.status==='ENDED'||invite.meeting.visibility!=='PRIVATE'||(invite.redeemedById&&invite.redeemedById!==user.id))throw errors.notFound('Invitation is invalid or expired.')
   const room=invite.meeting
   const [member,block]=await Promise.all([tx.personalMeetingMember.findUnique({where:{meetingId_userId:{meetingId:room.id,userId:user.id}}}),tx.userBlock.findFirst({where:{OR:[{blockerId:room.hostId,blockedId:user.id},{blockerId:user.id,blockedId:room.hostId}]}})])
   if(room.hostId===user.id||room.host.status!=='ACTIVE'||room.host.deletedAt||member?.status==='BANNED'||block)throw errors.notFound('Invitation is unavailable.')
   const updated=await tx.personalMeetingInvite.updateMany({where:{tokenHash:code,revokedAt:null,expiresAt:{gt:now},OR:[{redeemedById:null},{redeemedById:user.id}]},data:{redeemedById:user.id}})
   if(updated.count!==1)throw errors.conflict('Invitation already used.')
   await tx.personalMeetingMember.upsert({where:{meetingId_userId:{meetingId:room.id,userId:user.id}},create:{meetingId:room.id,userId:user.id},update:{}})
   return room
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  return jsonOk({meeting:personalMeetingPublic(meeting)},{headers})
 }
 if(!personalMeetingId(body.id))throw errors.notFound('Meeting unavailable.')
 const id=body.id,{meeting,access}=await personalMeetingAccess(id,user.id)
 if(body.action==='request-admission'){
  if(!meeting.waitingRoom||meeting.status==='ENDED'||access.canManage)throw errors.conflict('Waiting room is unavailable.')
  // Recheck eligibility inside the same serializable transaction as the
  // pending transition and durable host notification. Retries must not alert twice.
  const requestWaiting=()=>db.$transaction(async tx=>{
   const room=await tx.personalMeeting.findUnique({where:{id},select:personalMeetingSelect});if(!room||!room.waitingRoom||room.status==='ENDED'||room.hostId===user.id)throw errors.conflict('Waiting room is unavailable.')
   const [member,guest,block,mute]=await Promise.all([tx.personalMeetingMember.findUnique({where:{meetingId_userId:{meetingId:id,userId:user.id}}}),tx.user.findFirst({where:{id:user.id,status:'ACTIVE',deletedAt:null},select:{id:true}}),tx.userBlock.findFirst({where:{OR:[{blockerId:room.hostId,blockedId:user.id},{blockerId:user.id,blockedId:room.hostId}]},select:{blockerId:true}}),tx.userMute.findUnique({where:{muterId_mutedId:{muterId:room.hostId,mutedId:user.id}},select:{muterId:true}})])
   if(member?.status==='BANNED'||member?.waitingStatus==='DENIED')throw errors.forbidden('Admission was denied.')
   const allowed=personalAdmission({hostId:room.hostId,userId:user.id,hostActive:room.host.status==='ACTIVE'&&!room.host.deletedAt,userActive:!!guest,visibility:room.visibility,status:room.status,memberStatus:member?.status,blocked:!!block,waitingRoom:true,waitingStatus:member?.waitingStatus});if(!allowed.canView)throw errors.notFound('Meeting unavailable or invitation required.')
   let changed=false
   if(!member){if(room.visibility!=='PUBLIC')throw errors.forbidden('Invitation required.');await tx.personalMeetingMember.create({data:{meetingId:id,userId:user.id,waitingStatus:'PENDING'}});changed=true}
   else if(member.waitingStatus==='NONE'){changed=(await tx.personalMeetingMember.updateMany({where:{meetingId:id,userId:user.id,status:'ADMITTED',waitingStatus:'NONE'},data:{waitingStatus:'PENDING'}})).count===1}
   if(!changed||mute)return null
   return tx.notification.create({data:{userId:room.hostId,type:'PERSONAL_MEETING_WAITING',title:'A guest is waiting',body:'A guest requested admission. Open your meeting to review the request.',link:'#/personal-meetings/'+id}})
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  let notice:Awaited<ReturnType<typeof requestWaiting>>
  try{notice=await requestWaiting()}catch(e){if(!(e instanceof Prisma.PrismaClientKnownRequestError)||!['P2034','P2002'].includes(e.code))throw e;try{notice=await requestWaiting()}catch(retry){if(retry instanceof Prisma.PrismaClientKnownRequestError&&['P2034','P2002'].includes(retry.code))throw errors.conflict('Admission changed. Refresh and retry.');throw retry}}
  if(notice)await publishNotification(notice)
  const result=await personalMeetingAccess(id,user.id);return jsonOk({meeting:personalMeetingPublic(result.meeting),access:result.access},{headers})
 }
 if(body.action==='join'){
  if(!access.canJoin)throw errors.forbidden('This meeting is not live or you have no admission.')
  await rateLimit(req,'personal-meeting-token',15,60_000)
  return jsonOk(await createMeetingSfuToken(id,user,meeting.kind==='VIDEO',meeting.kind==='VOICE'),{headers})
 }
 if(!access.canManage)throw errors.forbidden('Only the meeting host can manage this room.')
 if(body.action==='start'){
  const updated=await db.personalMeeting.updateMany({where:{id,hostId:user.id,status:'SCHEDULED'},data:{status:'LIVE'}});if(updated.count!==1&&meeting.status!=='LIVE')throw errors.conflict('Meeting cannot be started.')
 }else if(body.action==='end'){
  await db.personalMeeting.updateMany({where:{id,hostId:user.id,status:{not:'ENDED'}},data:{status:'ENDED'}})
  await closeMeetingSfuRoom(id)
 }else if(body.action==='invite'){
  if(meeting.visibility!=='PRIVATE'||meeting.status==='ENDED')throw errors.conflict('Invitations require an open private meeting.')
  const code=randomBytes(32).toString('base64url');const expiresAt=new Date(Date.now()+PERSONAL_INVITE_TTL_MS)
  await db.personalMeetingInvite.create({data:{tokenHash:digest(code),meetingId:id,expiresAt}})
  return jsonOk({code,expiresAt,link:'/#/personal-meetings?invite='+code},{headers})
 }else if(body.action==='revoke-invites'){
  await db.personalMeetingInvite.updateMany({where:{meetingId:id,redeemedById:null,revokedAt:null},data:{revokedAt:new Date()}})
 }else if(body.action==='approve-admission'||body.action==='deny-admission'){
  if(!meeting.waitingRoom||meeting.status==='ENDED'||typeof body.userId!=='string'||body.userId===user.id)throw errors.badRequest('Invalid waiting-room action.')
  const updated=await db.personalMeetingMember.updateMany({where:{meetingId:id,userId:body.userId,status:'ADMITTED',waitingStatus:'PENDING'},data:{waitingStatus:body.action==='approve-admission'?'APPROVED':'DENIED'}});if(updated.count!==1)throw errors.conflict('This request is no longer pending.')
 }else if(body.action==='remove'){
  const target=body.userId;if(typeof target!=='string'||target.length>128||target===user.id)throw errors.badRequest('Invalid participant.')
  const exists=await db.user.findUnique({where:{id:target},select:{id:true}});if(!exists)throw errors.notFound('Participant unavailable.')
  await db.personalMeetingMember.upsert({where:{meetingId_userId:{meetingId:id,userId:target}},create:{meetingId:id,userId:target,status:'BANNED'},update:{status:'BANNED'}})
  await evictMeetingSfuParticipant(id,target)
 }else throw errors.badRequest('Unknown meeting action.')
 const result=await personalMeetingAccess(id,user.id);return jsonOk({meeting:personalMeetingPublic(result.meeting),access:result.access},{headers})
})}
