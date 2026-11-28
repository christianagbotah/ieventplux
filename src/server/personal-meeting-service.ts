import {db} from '@/lib/db'
import {personalAdmission} from './personal-meeting-policy'
import {errors} from './api'
import {configuredMeetingSfu} from './meeting-sfu-service'
export function personalMeetingEnabled(){return process.env.IEVENTPLUX_PERSONAL_MEETINGS_ENABLED==='true'&&!!configuredMeetingSfu()}
export const personalMeetingSelect={id:true,hostId:true,title:true,visibility:true,kind:true,status:true,createdAt:true,scheduledAt:true,durationMinutes:true,seriesId:true,waitingRoom:true,host:{select:{id:true,displayName:true,status:true,deletedAt:true}}} as const
export function personalMeetingPublic<T extends {host:{id:string;displayName:string}}>(row:T){const {host,...meeting}=row;return {...meeting,host:{id:host.id,displayName:host.displayName}}}
export async function personalMeetingAccess(id:string,userId:string){
 const meeting=await db.personalMeeting.findUnique({where:{id},select:personalMeetingSelect})
 if(!meeting)throw errors.notFound('Meeting unavailable.')
 const [member,user,block]=await Promise.all([db.personalMeetingMember.findUnique({where:{meetingId_userId:{meetingId:id,userId}},select:{status:true,waitingStatus:true}}),db.user.findFirst({where:{id:userId,status:'ACTIVE',deletedAt:null},select:{id:true}}),db.userBlock.findFirst({where:{OR:[{blockerId:meeting.hostId,blockedId:userId},{blockerId:userId,blockedId:meeting.hostId}]},select:{blockerId:true}})])
 const access=personalAdmission({hostId:meeting.hostId,userId,hostActive:meeting.host.status==='ACTIVE'&&!meeting.host.deletedAt,userActive:!!user,visibility:meeting.visibility,status:meeting.status,memberStatus:member?.status,blocked:!!block,waitingRoom:meeting.waitingRoom,waitingStatus:member?.waitingStatus})
 if(!access.canView)throw errors.notFound('Meeting unavailable or invitation required.')
 return {meeting,access:{...access,waitingStatus:member?.waitingStatus??'NONE'}}
}
