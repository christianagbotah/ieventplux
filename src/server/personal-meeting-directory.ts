import {personalMeetingId} from './personal-meeting-policy'
export function parseMeetingDirectory(params:URLSearchParams){
 const q=(params.get('q')??'').trim(),rawLimit=params.get('limit'),limit=rawLimit===null?100:Number(rawLimit),rawCursor=params.get('cursor')
 if(q.length>100||/[\u0000-\u001f\u007f]/.test(q)||!Number.isInteger(limit)||limit<1||limit>100||(rawLimit!==null&&!/^\d{1,3}$/.test(rawLimit)))return null
 let cursor:{createdAt:Date;id:string}|undefined
 if(rawCursor!==null){const pieces=rawCursor.split('~');if(pieces.length!==2||!personalMeetingId(pieces[1]))return null;const createdAt=new Date(pieces[0]!);if(!Number.isFinite(createdAt.getTime())||createdAt.toISOString()!==pieces[0])return null;cursor={createdAt,id:pieces[1]}}
 return {q,limit,cursor}
}
export function meetingDirectoryCursor(row:{createdAt:Date;id:string}){return row.createdAt.toISOString()+'~'+row.id}
// PostgreSQL ILIKE treats percent, underscore and backslash as pattern characters.
export function literalMeetingSearch(query:string){return query.replace(/[\\%_]/g,'\\$&')}
