/** Disposable CI-only HTTP admission smoke. Never use against a live account or database. */
import { db } from '../src/lib/db'
import { TokenVerifier,TrackSource } from 'livekit-server-sdk'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('CI-only personal meeting test')
const dbUrl=new URL(process.env.DATABASE_URL||'');if(!['localhost','127.0.0.1'].includes(dbUrl.hostname)||dbUrl.pathname!=='/ieventplux')throw new Error('Requires isolated test database')
const base='http://127.0.0.1:3029/api/v1'
const check=(condition:unknown,label:string)=>{if(!condition)throw new Error(label);console.log('PASS '+label)}
async function request(method:string,path:string,cookie?:string,body?:Record<string,unknown>){const response=await fetch(base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,data:await response.json(),cache:response.headers.get('cache-control')}}
async function login(email:string){const response=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'Dev@12345'})});check(response.ok,'seeded account signs in');const cookie=(response.headers.getSetCookie()[0]??'').split(';')[0];check(cookie.startsWith('ievx_session='),'isolated session');const me=await request('GET','/auth/me',cookie);return {cookie,id:me.data.user.id as string}}
type Actor=Awaited<ReturnType<typeof login>>
const action=(actor:Actor,name:string,body:Record<string,unknown>={})=>request('POST','/personal-meetings',actor.cookie,{...body,action:name,expectedUserId:actor.id})
const ids:string[]=[]
try{
 const host=await login('ama@example.dev'),guest=await login('kojo@example.dev'),outsider=await login('akua@example.dev')
 check((await request('GET','/personal-meetings')).status===401,'anonymous discovery denied')
 const created=await action(host,'create',{title:'Synthetic private voice meeting',visibility:'PRIVATE',kind:'VOICE'});check(created.status===200,'ordinary member creates private voice meeting');const id=created.data.meeting.id as string;ids.push(id)
 check((await action(host,'join',{id})).status===403,'scheduled room cannot issue media grant')
 check((await request('GET','/personal-meetings?id='+id,guest.cookie)).status===404,'uninvited account cannot read room')
 const list=await request('GET','/personal-meetings',guest.cookie);check(!list.data.items.some((r:{id:string})=>r.id===id)&&list.cache?.includes('no-store'),'private room absent from discovery')
 check((await action(host,'start',{id})).status===200,'host starts room')
 const invite=await action(host,'invite',{id});check(invite.status===200&&typeof invite.data.code==='string','host can generate private invitation')
 const code=invite.data.code;const accepted=await action(guest,'redeem',{code});check(accepted.status===200&&accepted.data.meeting.id===id,'guest redeems invitation')
 check((await action(outsider,'redeem',{code})).status===404,'same invitation cannot admit second account')
 check((await action(guest,'start',{id})).status===403,'guest cannot manage meeting')
 check((await action(outsider,'join',{id})).status===404,'uninvited guest cannot obtain SFU token')
 const joined=await action(guest,'join',{id});check(joined.status===200&&joined.cache?.includes('no-store'),'admitted guest obtains private room token')
 const verifier=new TokenVerifier(process.env.MEETING_SFU_API_KEY!,process.env.MEETING_SFU_API_SECRET!);const grant=await verifier.verify(joined.data.token);check(grant.sub===guest.id&&grant.video?.room==='ieventplux-meeting-'+id&&grant.video?.roomJoin,'signed grant scoped to guest and room');check(grant.video?.canPublishSources?.length===1&&grant.video.canPublishSources[0]===TrackSource.MICROPHONE,'voice-only grant denies camera and screen sources')
 const unused=await action(host,'invite',{id});check(unused.status===200,'additional invite available');check((await action(host,'revoke-invites',{id})).status===200,'host revokes unused links');check((await action(outsider,'redeem',{code:unused.data.code})).status===404,'revoked invite denied')
 const expired=await action(host,'invite',{id});check(expired.status===200,'expiry fixture created');await db.personalMeetingInvite.updateMany({where:{meetingId:id,redeemedById:null,revokedAt:null},data:{expiresAt:new Date(0)}});check((await action(outsider,'redeem',{code:expired.data.code})).status===404,'expired invitation denied')
 check((await action(host,'remove',{id,userId:guest.id})).status===200,'host removes guest');check((await action(guest,'join',{id})).status===404,'removed guest cannot rejoin');check((await action(host,'end',{id})).status===200,'host ends room');check((await action(host,'join',{id})).status===403,'ended room cannot issue media token')
 const pub=await action(host,'create',{title:'Synthetic public video meeting',visibility:'PUBLIC',kind:'VIDEO'});check(pub.status===200,'ordinary member creates public video room');const publicId=pub.data.meeting.id as string;ids.push(publicId);check((await action(host,'start',{id:publicId})).status===200,'public room starts');const visible=await request('GET','/personal-meetings',outsider.cookie);check(visible.data.items.some((r:{id:string})=>r.id===publicId),'live public room is discoverable');check((await action(outsider,'join',{id:publicId})).status===200,'public room admits signed-in account');check((await action(host,'end',{id:publicId})).status===200,'public room ends')
}finally{if(ids.length)await db.personalMeeting.deleteMany({where:{id:{in:ids}}});await db.$disconnect()}
