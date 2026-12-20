/** Isolated synthetic integration; no real attendees, payments or external delivery. */
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {db} from '../src/lib/db'
import {processScan} from '../src/server/services/checkin'
import {ticketQrPayload} from '../src/server/qr'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw Error('Unexpected test database.')
const base='http://127.0.0.1:3000/api/v1'
const check=(v:unknown,label:string)=>{if(!v)throw Error(label);console.log('PASS '+label)}
async function main(){
 const users:string[]=[],tickets:string[]=[]
 const actor=async()=>{
  const row=await db.user.create({data:{email:randomUUID()+'@example.invalid',displayName:'Synthetic transfer user',passwordHash:'synthetic'}})
  users.push(row.id)
  const token=randomBytes(32).toString('hex')
  await db.session.create({data:{userId:row.id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+600000)}})
  return {id:row.id,cookie:'ievx_session='+token}
 }
 const tier=await db.ticketType.findFirstOrThrow({select:{id:true,eventId:true}})
 const make=async(userId:string)=>{
  const row=await db.ticket.create({data:{userId,eventId:tier.eventId,ticketTypeId:tier.id,code:'TKT-CI-'+randomUUID().toUpperCase(),holderName:'Synthetic ticket',qrSecret:'synthetic-transfer-fixture'}})
  tickets.push(row.id);return row
 }
 const post=async(path:string,cookie:string,body:object={})=>{
  const r=await fetch(base+path,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  return {status:r.status,data:await r.json()}
 }
 try{
  const sender=await actor(),a=await actor(),b=await actor(),scanner=await actor()
  const ticket=await make(sender.id)
  const issue=await post('/tickets/'+ticket.id,sender.cookie,{action:'transfer'})
  check(issue.status===200&&typeof issue.data.transferToken==='string','holder creates transfer invitation')
  const claimPath='/tickets/transfer/'+issue.data.transferToken
  const attempts=await Promise.all([post(claimPath,a.cookie),post(claimPath,b.cookie)])
  check(attempts.filter(r=>r.status===200).length===1,'exactly one concurrent recipient succeeds')
  const current=await db.ticket.findUniqueOrThrow({where:{id:ticket.id}})
  check(current.userId!==sender.id&&current.transferToken===null&&current.code!==ticket.code,'successful transfer rotates credential and consumes invitation')
  const history=async(cookie:string,query='')=>{
   const r=await fetch(base+'/tickets?history=1&status=TRANSFERRED'+query,{headers:{Cookie:cookie}})
   check(r.status===200,'history wallet query succeeds');return await r.json()
  }
  const sent=await history(sender.cookie)
  check(sent.items.length===1&&sent.total===1&&sent.items[0].status==='TRANSFERRED'&&sent.items[0].historyOnly===true&&sent.items[0].code===''&&!!sent.items[0].transferredAt,'former holder has one credential-free history row')
  const record=sent.items[0]
  check(!('qrPayload' in record)&&!('sourceTicketId' in record)&&!('formerHolderId' in record)&&!('transferToken' in record),'history projection excludes private identifiers and QR')
  check((await history(a.cookie)).items.length===0&&(await history(b.cookie)).items.length===0,'other accounts cannot read former holder history')
  const all=await fetch(base+'/tickets?history=1',{headers:{Cookie:sender.cookie}}).then(r=>r.json())
  check(all.items.some((x:{id:string})=>x.id===record.id),'history appears in all-status wallet')
  check((await history(sender.cookie,'&query=qa-absent-title-4182')).items.length===0,'history obeys event filter')
  const old=await fetch(base+'/tickets?status=TRANSFERRED',{headers:{Cookie:sender.cookie}}).then(r=>r.json())
  check(!old.items.some((x:{historyOnly?:boolean})=>x.historyOnly),'legacy wallet does not see history-only records')
  const beyond=await history(sender.cookie,'&page=2&pageSize=1')
  check(beyond.total===1&&beyond.items.length===0&&!beyond.hasMore,'history pagination preserves total beyond final page')

  check((await fetch(base+'/tickets/'+encodeURIComponent(record.id)+'?lifecycle=1',{headers:{Cookie:sender.cookie}})).status===404,'history id cannot open an admission pass')
  const scan=(payload:string)=>processScan({eventId:ticket.eventId,scannerId:scanner.id,payload,clientScanId:'transfer-ci-'+randomUUID(),source:'ONLINE'})
  check((await scan(ticket.code)).result==='INVALID','previous entry code is no longer accepted')
  check((await scan(ticketQrPayload(ticket.id,ticket.code))).result==='INVALID','previous QR is no longer accepted')
  check((await scan(ticketQrPayload(current.id,current.code))).result==='ADMITTED','new holder credential admits normally')
  const competing=await make(sender.id)
  const second=await post('/tickets/'+competing.id,sender.cookie,{action:'transfer'})
  check(second.status===200,'second invitation created')
  const [claimed,admitted]=await Promise.all([
    post('/tickets/transfer/'+second.data.transferToken,a.cookie),
    processScan({eventId:competing.eventId,scannerId:scanner.id,payload:competing.code,clientScanId:'transfer-race-'+randomUUID(),source:'ONLINE'})
  ])
  const final=await db.ticket.findUniqueOrThrow({where:{id:competing.id}})
  check((claimed.status===200&&admitted.result==='INVALID'&&final.userId===a.id&&final.status==='VALID')||
    (claimed.status!==200&&admitted.result==='ADMITTED'&&final.userId===sender.id&&final.status==='CHECKED_IN'),'admission and transfer cannot both win')
  check((await history(sender.cookie)).total=== (claimed.status===200?2:1),'failed transfer creates no history record')
  console.log('TICKET_TRANSFER_INTEGRITY_SMOKE_PASS')
 }finally{
  await db.admissionScan.deleteMany({where:{ticketId:{in:tickets}}})
  await db.ticket.deleteMany({where:{id:{in:tickets}}})
  await db.notification.deleteMany({where:{userId:{in:users}}})
  await db.session.deleteMany({where:{userId:{in:users}}})
  await db.user.deleteMany({where:{id:{in:users}}})
 }
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Transfer smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
