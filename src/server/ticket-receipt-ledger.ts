import type { Prisma } from '@prisma/client'

/** All receipt effects share the caller's order transaction. Existing account
 * IDs and historical journal keys stay unchanged. Unallocated receipts never
 * become organizer payable or platform revenue. */
export async function postTicketReceipt(tx: Prisma.TransactionClient, input:{
  orderId:string; attemptId:string; orgId:string; amountMinor:number; feeMinor:number; review:boolean; reference:string
}){
 const {orderId,attemptId,orgId,amountMinor,feeMinor,review,reference}=input
 if(!Number.isSafeInteger(amountMinor)||amountMinor<=0||!Number.isSafeInteger(feeMinor)||feeMinor<0||feeMinor>amountMinor)throw new Error('Invalid receipt amounts')
 const key=(review?'order-receipt-review:':'order-payment:')+orderId+':'+attemptId
 const existing=await tx.ledgerJournal.findUnique({where:{idempotencyKey:key}})
 if(existing)throw new Error('Receipt journal already exists; reconcile historical state before posting.')
 const lines=[
  {orgId:null,code:'collections',name:'Collections clearing',type:'ASSET',direction:'DEBIT',amountMinor},
  ...(review?[{orgId:null,code:'unallocated_receipts',name:'Unallocated customer receipts',type:'LIABILITY',direction:'CREDIT',amountMinor}]:[
   {orgId:null,code:'platform_fees',name:'Ticket commission revenue',type:'REVENUE',direction:'CREDIT',amountMinor:feeMinor},
   {orgId,code:'organizer_payable',name:'Organizer payable',type:'LIABILITY',direction:'CREDIT',amountMinor:amountMinor-feeMinor},
  ]),
 ].filter(x=>x.amountMinor>0)
 // PostgreSQL nullable unique columns do not protect platform account creation.
 // Serialize account lookup/creation in deterministic order for this posting path.
 const entries:{accountId:string;direction:string;amountMinor:number}[]=[]
 for(const line of lines.sort((a,b)=>(a.orgId??'') .localeCompare(b.orgId??'')||a.code.localeCompare(b.code))){
  const scope=line.orgId??'platform'
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('ticket-receipt-account:' || ${scope}),hashtext(${line.code}))`
  const accounts=await tx.ledgerAccount.findMany({where:{orgId:line.orgId,code:line.code},take:2})
  if(accounts.length>1)throw new Error('Duplicate ledger accounts require reconciliation.')
  const account=accounts[0]??await tx.ledgerAccount.create({data:{orgId:line.orgId,code:line.code,name:line.name,type:line.type,currency:'GHS'}})
  if(account.type!==line.type||account.currency!=='GHS')throw new Error('Invalid ledger account configuration.')
  entries.push({accountId:account.id,direction:line.direction,amountMinor:line.amountMinor})
 }
 const journal=await tx.ledgerJournal.create({data:{idempotencyKey:key,orgId,refType:review?'ADJUSTMENT':'ORDER_PAYMENT',refId:orderId,memo:(review?'Unallocated ticket receipt ':'Ticket sale ')+reference,createdBy:'system:fulfilment'}})
 await tx.ledgerEntry.createMany({data:entries.map(e=>({...e,journalId:journal.id}))})
 return journal.id
}
