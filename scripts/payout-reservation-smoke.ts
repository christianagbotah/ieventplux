import {randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {postJournal,accountBalanceMinor} from '../src/server/ledger'
import {requestPayout,approvePayout,submitPayout,markPayoutPaid,failPayout} from '../src/server/services/payout-settlement'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Unexpected database.')
function check(v:unknown,label:string){if(!v)throw new Error(label);console.log('PASS '+label)}
async function main(){
 const marker='ci-payout-'+randomUUID()
 const user=await db.user.create({data:{email:marker+'@example.invalid',displayName:'Synthetic payout requester',passwordHash:'synthetic'}})
 const approver=await db.user.create({data:{email:marker+'-review@example.invalid',displayName:'Synthetic finance officer',passwordHash:'synthetic'}})
 const org=await db.organization.create({data:{ownerId:user.id,name:'Synthetic payout organizer',slug:marker,status:'ACTIVE'}})
 const request=(amountMinor:number)=>requestPayout({orgId:org.id,requestedBy:user.id,amountMinor,destination:{momoNumber:'0000000000',recipientName:'Synthetic CI only'}})
 try{
  await postJournal({idempotencyKey:marker,orgId:org.id,refType:'ADJUSTMENT',refId:marker,memo:'Synthetic payable only',createdBy:'ci',lines:[{accountCode:'collections',orgScoped:false,direction:'DEBIT',amountMinor:1000},{accountCode:'organizer_payable',orgScoped:true,direction:'CREDIT',amountMinor:1000}]})
  const claims=await Promise.allSettled([request(700),request(700)])
  check(claims.filter(c=>c.status==='fulfilled').length===1,'simultaneous payout requests cannot exceed payable')
  const won=claims.find(c=>c.status==='fulfilled')
  if(!won||won.status!=='fulfilled')throw new Error('Missing payout')
  const first=won.value
  check(await approvePayout(first.id,user.id).then(()=>false,()=>true),'requester cannot approve own payout')
  await approvePayout(first.id,approver.id)
  const submits=await Promise.all([submitPayout(first.id),submitPayout(first.id)])
  check(submits.every(s=>s.submitted),'simulator submission is idempotent')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'payout:'+first.id}})===1,'one payout journal')
  check(await accountBalanceMinor(org.id,'organizer_payable')===300,'payable debited exactly once')
  check(await db.settlementHold.count({where:{orgId:org.id,releasedAt:null}})===0,'reservation released on posted debit')
  const settled=await Promise.all([markPayoutPaid(first.id),markPayoutPaid(first.id)])
  check(settled.filter(s=>s.changed).length===1&&await db.ledgerJournal.count({where:{idempotencyKey:'payout-settlement:'+first.id}})===1,'clearing liability settled exactly once')
  check(await failPayout(first.id,'Synthetic late contradictory outcome').then(()=>false,()=>true),'terminal paid result cannot reverse')
  const second=await request(300)
  await approvePayout(second.id,approver.id)
  await submitPayout(second.id)
  const failures=await Promise.all([failPayout(second.id,'Synthetic failure'),failPayout(second.id,'Synthetic failure')])
  check(failures.filter(s=>s.changed).length===1&&await accountBalanceMinor(org.id,'organizer_payable')===300,'failed payout restores payable once')
  check(await db.ledgerJournal.count({where:{idempotencyKey:'payout-reversal:'+second.id}})===1,'single failed transfer reversal')
  console.log('PAYOUT_RESERVATION_SMOKE_PASS')
 }finally{await db.organization.update({where:{id:org.id},data:{status:'SUSPENDED'}})}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Payout smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
