import {randomUUID} from 'node:crypto'
import {db} from '../src/lib/db'
import {ensurePlatformAccounts,postJournal,reverseJournal,postJournalByAccountIds} from '../src/server/ledger'
if(process.env.CI!=='true'||process.env.IEVENTPLUX_ISOLATED_DB_TEST!=='yes'||process.env.NODE_ENV==='production')throw new Error('Isolated CI only.')
const url=new URL(process.env.DATABASE_URL??'')
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/ieventplux')throw new Error('Unexpected database.')
function check(v:unknown,label:string){if(!v)throw new Error(label);console.log('PASS '+label)}
async function main(){
 await Promise.all([ensurePlatformAccounts(),ensurePlatformAccounts()])
 check(await db.ledgerAccount.count({where:{orgId:null,code:'collections'}})===1,'platform ledger account identity serialized')
 const marker='ci-ledger-'+randomUUID()
 const input={idempotencyKey:marker,refType:'ADJUSTMENT' as const,refId:marker,memo:'Synthetic ledger test only',createdBy:'ci',lines:[
  {accountCode:'collections',orgScoped:false,direction:'DEBIT' as const,amountMinor:500},
  {accountCode:'adjustments',orgScoped:false,direction:'CREDIT' as const,amountMinor:500},
 ]}
 const posts=await Promise.all([postJournal(input),postJournal(input)])
 check(posts[0].journalId===posts[1].journalId&&posts.filter(x=>!x.replay).length===1,'concurrent identical journals post exactly once')
 check(await postJournal({...input,lines:input.lines.map(l=>({...l,amountMinor:501}))}).then(()=>false,()=>true),'changed amount cannot reuse journal identity')
 const journal=await db.ledgerJournal.findUniqueOrThrow({where:{id:posts[0].journalId},include:{entries:true}})
 const reversals=await Promise.all([reverseJournal(journal.id,marker+'-reverse-a','Synthetic reversal','ci'),reverseJournal(journal.id,marker+'-reverse-b','Synthetic reversal','ci')])
 check(reversals[0].journalId===reversals[1].journalId&&reversals.filter(x=>!x.replay).length===1,'different concurrent reversal keys cannot reverse twice')
 const reversal=await db.ledgerJournal.findUniqueOrThrow({where:{id:reversals[0].journalId},include:{entries:true}})
 check(reversal.entries.length===journal.entries.length&&journal.entries.every(e=>reversal.entries.some(r=>r.accountId===e.accountId&&r.amountMinor===e.amountMinor&&r.direction!==e.direction)),'reversal uses exact original account IDs and opposite directions')
 check((await db.ledgerJournal.findUniqueOrThrow({where:{id:journal.id}})).reversedBy===reversal.id,'original reversal link committed atomically')
 const orgAccount=await db.ledgerAccount.findFirstOrThrow({where:{orgId:{not:null},code:'organizer_payable'}})
 check(await postJournalByAccountIds({...input,idempotencyKey:marker+'-bad-scope',lines:[{accountId:journal.entries[0].accountId,direction:'DEBIT',amountMinor:500},{accountId:orgAccount.id,direction:'CREDIT',amountMinor:500}]}).then(()=>false,()=>true),'cross-organization ledger entry rejected')
 console.log('LEDGER_INTEGRITY_SMOKE_PASS')
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Ledger smoke failed');process.exitCode=1}).finally(()=>db.$disconnect())
