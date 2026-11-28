export const PERSONAL_MEETING_PREFIX='personal-'
export const PERSONAL_INVITE_TTL_MS=24*60*60*1000
export function personalMeetingId(id:unknown):id is string{return typeof id==='string'&&/^personal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)}
export function validPersonalInvite(code:unknown):code is string{return typeof code==='string'&&/^[A-Za-z0-9_-]{43}$/.test(code)}
export function personalAdmission(input:{hostId:string;userId:string;hostActive:boolean;userActive:boolean;visibility:string;status:string;memberStatus?:string|null;blocked:boolean;waitingRoom?:boolean;waitingStatus?:string|null}){
 const host=input.userId===input.hostId
 const visible=input.hostActive&&input.userActive&&!input.blocked&&input.memberStatus!=='BANNED'&&(host||input.visibility==='PUBLIC'||input.memberStatus==='ADMITTED')
 return {canView:visible,canManage:visible&&host,canJoin:visible&&input.status==='LIVE'&&(!input.waitingRoom||host||input.waitingStatus==='APPROVED')}
}
export function personalMeetingDraft(body:Record<string,unknown>){const title=typeof body.title==='string'?body.title.trim():'';if(title.length<3||title.length>100||(body.visibility!=='PUBLIC'&&body.visibility!=='PRIVATE')||(body.kind!=='VOICE'&&body.kind!=='VIDEO'))return null;return {title,visibility:String(body.visibility),kind:String(body.kind)}}

export function personalSchedule(body:Record<string,unknown>,now=Date.now()){
 const waitingRoom=body.waitingRoom===true, count=body.repeatCount??1,durationMinutes=body.durationMinutes??60
 if((body.waitingRoom!==undefined&&typeof body.waitingRoom!=='boolean')||typeof count!=='number'||!Number.isInteger(count)||count<1||count>12||typeof durationMinutes!=='number'||!Number.isInteger(durationMinutes)||durationMinutes<15||durationMinutes>480)return null
 if(body.scheduledAt==null||body.scheduledAt==='')return count===1?{dates:[null],durationMinutes,waitingRoom}:null
 if(typeof body.scheduledAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.scheduledAt))return null
 const start=new Date(body.scheduledAt),ms=start.getTime();if(!Number.isFinite(ms)||start.toISOString()!==body.scheduledAt||ms<now-60000||ms+(count-1)*7*86400000>now+365*86400000)return null
 return {dates:Array.from({length:count},(_,i)=>new Date(ms+i*7*86400000)),durationMinutes,waitingRoom}
}
