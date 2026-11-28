export const PERSONAL_MEETING_PREFIX='personal-'
export const PERSONAL_INVITE_TTL_MS=24*60*60*1000
export function personalMeetingId(id:unknown):id is string{return typeof id==='string'&&/^personal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)}
export function validPersonalInvite(code:unknown):code is string{return typeof code==='string'&&/^[A-Za-z0-9_-]{43}$/.test(code)}
export function personalAdmission(input:{hostId:string;userId:string;hostActive:boolean;userActive:boolean;visibility:string;status:string;memberStatus?:string|null;blocked:boolean}){
 const host=input.userId===input.hostId
 const visible=input.hostActive&&input.userActive&&!input.blocked&&input.memberStatus!=='BANNED'&&(host||input.visibility==='PUBLIC'||input.memberStatus==='ADMITTED')
 return {canView:visible,canManage:visible&&host,canJoin:visible&&input.status==='LIVE'}
}
export function personalMeetingDraft(body:Record<string,unknown>){const title=typeof body.title==='string'?body.title.trim():'';if(title.length<3||title.length>100||!['PUBLIC','PRIVATE'].includes(String(body.visibility))||!['VOICE','VIDEO'].includes(String(body.kind)))return null;return {title,visibility:String(body.visibility),kind:String(body.kind)}}
