/** Isolated seeded CI only; never run against live accounts. */
import {db} from '../src/lib/db'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw Error('CI only')
const url=new URL(process.env.DATABASE_URL||'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.pathname!=='/ieventplux')throw Error('Disposable database required')
const base='http://127.0.0.1:3029/api/v1'
const ips=new Map<string,string>()
const check=(v:unknown,label:string)=>{if(!v)throw Error(label);console.log('PASS '+label)}
async function req(method:string,path:string,cookie?:string,body?:Record<string,unknown>){
 const r=await fetch(base+path,{method,headers:{'X-Forwarded-For':cookie?ips.get(cookie)??'192.0.2.230':'192.0.2.230',...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})
 return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')}
}
async function login(email:string){
 const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'Dev@12345'})})
 const cookie=(r.headers.getSetCookie()[0]??'').split(';')[0]??''
 check(r.ok&&cookie.startsWith('ievx_session='),'seed account session')
 ips.set(cookie,'192.0.2.'+(100+ips.size))
 return cookie
}
try{
 const owner=await login('pastor@lightworld.dev'),visitor=await login('ama@example.dev'),admin=await login('admin@ieventplux.dev')
 const org=await db.organization.findUniqueOrThrow({where:{slug:'lightworld-chapel'}})
 const sample={orgId:org.id,title:'CI synthetic vacancy',description:'Coordinate event logistics and attendee support.',city:'Accra',employmentType:'FULL_TIME',applicationInstructions:'Contact the organization through its official office.',closesAt:new Date(Date.now()+864000000).toISOString()}
 check((await req('POST','/job-listings',undefined,sample)).status===401,'anonymous submission denied')
 check((await req('POST','/job-listings',visitor,sample)).status===403,'nonowner submission denied')
 check((await req('POST','/job-listings',owner,{...sample,status:'PUBLISHED'})).status===400,'cannot inject publication state')
 check((await req('GET','/job-listings?expectedUserId=stale',owner)).status===409,'stale account cannot list vacancies')
 check((await req('POST','/job-listings?expectedUserId=stale',owner,sample)).status===409,'stale account cannot submit vacancy')
 const created=await req('POST','/job-listings',owner,sample);check(created.status===201&&created.data.item.status==='PENDING','verified owner submits pending')
 const id=created.data.item.id as string,detail='/discovery/jobs/'+id,review='/admin/job-listings/'+id,report=detail+'/report'
 check((await req('GET',detail)).status===404,'pending vacancy hidden')
 check((await req('GET','/job-listings?before='+id,visitor)).status===400,'foreign vacancy cursor rejected')
 check((await req('GET','/job-listings?pageSize=1.5',owner)).status===400,'fractional vacancy page rejected')
 const older=await req('GET','/job-listings?before='+id+'&pageSize=1',owner);check(older.status===200&&older.data.items.length<=1&&older.data.items.every((j:{id:string})=>j.id!==id),'scoped older vacancy page excludes anchor')
 check((await req('PATCH','/job-listings/'+id+'?expectedUserId=stale',owner,{action:'WITHDRAW'})).status===409,'stale account cannot withdraw vacancy')
 check(!(await req('GET','/discovery/jobs')).data.items.some((j:{id:string})=>j.id===id),'pending vacancy absent from public list')
 check((await req('GET','/job-listings',owner)).cache?.includes('no-store'),'owner list private')
 check(!(await req('GET','/job-listings',visitor)).data.items.some((j:{id:string})=>j.id===id),'other user cannot read submissions')
 check((await req('PATCH','/job-listings/'+id,visitor,{action:'WITHDRAW'})).status===404,'other user cannot withdraw')
 check((await req('PATCH',review,visitor,{action:'APPROVE',reason:'Synthetic review approved'})).status===403,'ordinary user cannot approve')
 check((await req('PATCH',review,admin,{action:'APPROVE',reason:'Synthetic review approved'})).status===401,'admin elevation required')
 check((await req('POST','/auth/elevate',admin,{password:'Dev@12345'})).status===200,'admin confirms password')
 check((await req('PATCH',review,admin,{action:'APPROVE',reason:'Synthetic review approved'})).status===200,'independent admin approves')
 const publicRow=await req('GET',detail);check(publicRow.status===200&&!('orgId'in publicRow.data.item)&&!('status'in publicRow.data.item),'public projection excludes internal fields')
 check((await req('POST',report,undefined,{reason:'FRAUD'})).status===401,'anonymous reporting denied')
 check((await req('POST',report+'?expectedUserId=stale',visitor,{reason:'FRAUD'})).status===409,'stale account cannot report vacancy')
 check((await req('POST',report,visitor,{reason:'FRAUD',details:'unrequested'})).status===400,'report rejects extra data')
 for(let i=0;i<2;i++)check((await req('POST',report,visitor,{reason:'FRAUD'})).status===200,'report accepted or deduplicated')
 check(await db.moderationReport.count({where:{targetType:'JOB_LISTING',targetId:id}})===1,'one open report after repeat')
 check((await req('GET','/admin/job-listings',admin)).data.items.some((j:{id:string;openReports:number})=>j.id===id&&j.openReports===1),'admin sees open report count')
 const firstReport=await db.moderationReport.findFirstOrThrow({where:{targetType:'JOB_LISTING',targetId:id}})
 check((await req('POST','/admin/moderation/'+firstReport.id+'/action',admin,{action:'REMOVE_CONTENT',note:'Synthetic bypass attempt'})).status===400,'generic moderation cannot bypass vacancy review')
 check((await req('PATCH',review,admin,{action:'DISMISS_REPORTS',reason:'Synthetic reports independently reviewed'})).status===200,'elevated admin dismisses reviewed reports')
 check((await req('GET',detail)).status===200,'dismissal preserves published vacancy')
 check((await req('POST',report,visitor,{reason:'SPAM'})).status===200,'new report allowed after dismissal')
 check((await req('GET','/discovery/jobs?cursor=invalid')).status===400,'invalid cursor rejected')
 check((await req('PATCH',review,admin,{action:'REJECT',reason:'Synthetic abuse review complete'})).status===200,'admin rejects published listing')
 check((await req('GET',detail)).status===404,'rejected listing hidden')
 check(await db.moderationReport.count({where:{targetType:'JOB_LISTING',targetId:id,status:'ACTIONED'}})===1,'rejection resolves report')
 const second=await req('POST','/job-listings',owner,{...sample,title:'CI second synthetic vacancy'});check(second.status===201,'second vacancy submitted')
 const secondId=second.data.item.id
 check((await req('PATCH','/job-listings/'+secondId,owner,{action:'WITHDRAW'})).status===200,'owner withdraws')
 check((await req('PATCH','/admin/job-listings/'+secondId,admin,{action:'APPROVE',reason:'Synthetic review attempt'})).status===400,'withdrawn vacancy cannot be approved')
}finally{await db.$disconnect()}
