// Export only the selected occurrence. No private invite or media token in files.
export function meetingCalendar(meeting:{id:string;title:string;scheduledAt?:string|null;durationMinutes?:number;visibility:string},now=new Date()){
 if(!meeting.scheduledAt||!/^personal-[0-9a-f-]{36}$/.test(meeting.id))throw Error('This meeting does not have a scheduled time.')
 const start=new Date(meeting.scheduledAt),minutes=meeting.durationMinutes??60;if(!Number.isFinite(start.getTime())||!Number.isInteger(minutes)||minutes<15||minutes>480)throw Error('Invalid meeting schedule.')
 const stamp=(d:Date)=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
 const escape=(v:string)=>v.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;')
 const url='https://ieventplux.lightworldtech.com/#/personal-meetings'+(meeting.visibility==='PUBLIC'?'/'+meeting.id:'')
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//iEventPlux//Meetings//EN','BEGIN:VEVENT','UID:'+meeting.id+'@ieventplux.lightworldtech.com','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(start),'DTEND:'+stamp(new Date(start.getTime()+minutes*60000)),'SUMMARY:'+escape(meeting.title),'DESCRIPTION:'+escape('Open iEventPlux to join. Private meetings require admission.'),'URL:'+url,'END:VEVENT','END:VCALENDAR',''].join('\r\n')
}
