/** Custom schemes are not origin-verified. Carry only a room identifier, never an invite or media token. */
export function meetingLinkId(input:unknown):string|undefined {
 return typeof input==='string'&&/^personal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input)?input:undefined
}
export function publicMeetingAppLink(meeting:{id:string;visibility:string}):string|undefined {
 const id=meetingLinkId(meeting.id)
 return meeting.visibility==='PUBLIC'&&id?'ieventplux://personal-meetings/'+id:undefined
}
