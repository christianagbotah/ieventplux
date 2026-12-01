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
