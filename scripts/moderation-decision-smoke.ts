/** Disposable CI fixtures only; no real user moderation or external communication. */
import {randomBytes,createHash} from 'node:crypto'
import {db} from '../src/lib/db'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw Error('Unexpected test database.')
const users:string[]=[],reports:string[]=[],comments:string[]=[]
const key=()=>randomBytes(24).toString('hex')
function check(v:unknown,label:string){if(!v)throw Error(label);console.log('PASS '+label)}
async function actor(role:'USER'|'MODERATOR'|'FINANCE_ADMIN'|'SUPER_ADMIN'='USER'){
 const u=await db.user.create({data:{email:key()+'@example.invalid',displayName:'Synthetic review fixture',passwordHash:'synthetic',role}})
 users.push(u.id)
 const token=key()
 await db.session.create({data:{userId:u.id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+600000)}})
 return {id:u.id,cookie:'ievx_session='+token}
}
async function report(reporterId:string,targetType:string,targetId:string){
 const r=await db.moderationReport.create({data:{reporterId,targetType,targetId,reason:'SPAM',details:'Synthetic CI report only.'}})
 reports.push(r.id);return r.id
}
async function main(){
 try{
  const customer=await actor(),author=await actor(),moderator=await actor('MODERATOR'),otherModerator=await actor('MODERATOR'),finance=await actor('FINANCE_ADMIN')
  const event=await db.event.findFirstOrThrow({select:{id:true}})
  const comment=async()=>{
   const r=await db.comment.create({data:{eventId:event.id,userId:author.id,body:'Synthetic review fixture only.'}})
   comments.push(r.id);return r.id
  }
  const call=async(user:typeof customer|null,path='',input?:object)=>{
   const r=await fetch('http://127.0.0.1:3000/api/v1/admin/moderation'+path,{method:input?'POST':'GET',headers:{'Content-Type':'application/json','x-forwarded-for':'192.0.2.103',...(user?{Cookie:user.cookie}:{})},body:input?JSON.stringify(input):undefined})
   return {status:r.status,data:await r.json(),headers:r.headers}
  }
  const decide=(user:typeof customer,id:string,action:string,note='Synthetic independent review.',expectedUserId=user.id)=>call(user,'/'+id+'/action',{action,note,expectedUserId})
  const superAdmin=await actor('SUPER_ADMIN')
  const operational=async(user:typeof customer,section:string,query='')=>{
   const r=await fetch('http://127.0.0.1:3000/api/v1/admin/'+section+query,{headers:{Cookie:user.cookie,'x-forwarded-for':'192.0.2.103'}})
   return {status:r.status,data:await r.json(),headers:r.headers}
  }
  for(const section of ['audit','sms','outbox','ops','hubtel','integrations']){
   check((await operational(moderator,section)).status===403&&(await operational(finance,section)).status===403,'restricted operational section '+section)
  }
  check((await operational(superAdmin,'audit','?expectedUserId='+moderator.id)).status===409,'stale operational account rejected')
  check((await operational(superAdmin,'audit','?pageSize=101')).status===400,'invalid audit page rejected')
  for(const [section,fields] of [
   ['audit',['id','actorLabel','action','entityType','entityId','createdAt']],
   ['sms',['id','channel','status','provider','purpose','segmentsCount','createdAt']],
   ['outbox',['id','type','status','runAt','attempts','maxAttempts','createdAt','completedAt']]
  ] as const){
   const result=await operational(superAdmin,section,section==='outbox'?'':'?page=1&pageSize=2')
   check(result.status===200&&result.headers.get('cache-control')?.includes('no-store'),'private operational '+section+' summary')
   check(result.data.items.every((row:object)=>Object.keys(row).sort().join(',')===[...fields].sort().join(',')),'reviewed fields only for '+section)
   if(section!=='outbox')check(result.data.page===1&&result.data.items.length<=2&&typeof result.data.hasMore==='boolean','bounded '+section+' pagination')
  }
  const commentId=await comment(),id=await report(customer.id,'COMMENT',commentId)
  check((await call(null)).status===401,'anonymous moderation queue denied')
  check((await call(customer)).status===403&&(await call(finance)).status===403,'ordinary and finance accounts cannot review moderation')
  const queue=await call(moderator)
  check(queue.status===200&&queue.headers.get('cache-control')?.includes('no-store'),'moderation queue is private')
  const row=queue.data.items.find((r:{id:string})=>r.id===id)
  check(row?.actions.includes('REMOVE_CONTENT')&&!row.actions.includes('SUSPEND_USER')&&!('email' in row.reporter),'queue exposes only supported actions and reviewed reporter fields')
  check((await decide(moderator,id,'SUSPEND_USER')).status===409,'unsupported target action rejected')
  check((await decide(moderator,id,'REVIEWING','',customer.id)).status===409,'stale reviewer account rejected')
  check((await decide(moderator,id,'REMOVE_CONTENT','short')).status===400,'impactful action requires review reason')
  const reviewed=await decide(moderator,id,'REVIEWING')
  check(reviewed.status===200&&reviewed.data.status==='REVIEWING','reviewing remains open')
  check((await call(moderator)).data.items.some((r:{id:string;status:string})=>r.id===id&&r.status==='REVIEWING'),'reviewing report stays in queue')
  check((await db.comment.findUniqueOrThrow({where:{id:commentId}})).status==='VISIBLE','reviewing does not remove content')
  const removed=await decide(moderator,id,'REMOVE_CONTENT')
  check(removed.status===200&&removed.data.status==='ACTIONED','supported removal commits')
  check((await db.comment.findUniqueOrThrow({where:{id:commentId}})).status==='REMOVED','target removal committed')
  check(await db.auditLog.count({where:{entityId:id,action:'moderation.remove_content'}})===1,'removal has exactly one audit record')
  check((await decide(moderator,id,'DISMISS')).status===409,'resolved report cannot be actioned twice')
  const own=await report(moderator.id,'COMMENT',await comment())
  check((await decide(moderator,own,'DISMISS')).status===403,'reviewer cannot decide own generic report')
  const staff=await report(customer.id,'USER',finance.id)
  check((await decide(moderator,staff,'SUSPEND_USER')).status===409,'staff account protected')
  check((await db.user.findUniqueOrThrow({where:{id:finance.id}})).status==='ACTIVE','staff remains active')
  const competingComment=await comment(),competing=await report(customer.id,'COMMENT',competingComment)
  const race=await Promise.all([decide(moderator,competing,'REMOVE_CONTENT'),decide(otherModerator,competing,'DISMISS')])
  check(race.filter(r=>r.status===200).length===1&&race.filter(r=>r.status===409).length===1,'competing final review has one winner')
  const final=await db.moderationReport.findUniqueOrThrow({where:{id:competing}})
  const target=await db.comment.findUniqueOrThrow({where:{id:competingComment}})
  check((final.status==='ACTIONED'&&target.status==='REMOVED')||(final.status==='DISMISSED'&&target.status==='VISIBLE'),'target and report agree after race')
  check(await db.auditLog.count({where:{entityId:competing,action:{in:['moderation.remove_content','moderation.dismiss']}}})===1,'race leaves one final audit record')
  console.log('MODERATION_DECISION_HTTP_SMOKE_PASS')
 }finally{
  await db.moderationReport.deleteMany({where:{id:{in:reports}}})
  await db.comment.deleteMany({where:{id:{in:comments}}})
  await db.session.deleteMany({where:{userId:{in:users}}})
  await db.user.deleteMany({where:{id:{in:users}}})
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Moderation smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
