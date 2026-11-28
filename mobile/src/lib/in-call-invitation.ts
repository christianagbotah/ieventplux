/** Only use relative, first-party invitation paths returned by the room API. */
export function inCallInvitePath(input:{meetingId:string;visibility:string;canManage:boolean;status:string;privateLink?:unknown}):string|undefined {
 if(!input.canManage||input.status!=='LIVE'||!/^personal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input.meetingId))return undefined
 if(input.visibility==='PUBLIC')return '/#/personal-meetings/'+input.meetingId
 if(input.visibility==='PRIVATE'&&typeof input.privateLink==='string'&&/^\/#\/personal-meetings\?invite=[A-Za-z0-9_-]{43}$/.test(input.privateLink))return input.privateLink
 return undefined
}
