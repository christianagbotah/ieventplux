import type {Prisma} from '@prisma/client'
import {postJournalInTransaction,type JournalLine} from './ledger'

/** One shared posting implementation for every financial receipt. */
export async function postTicketReceipt(tx:Prisma.TransactionClient,input:{
 orderId:string;attemptId:string;orgId:string;amountMinor:number;feeMinor:number;review:boolean;reference:string
}){
 const {orderId,attemptId,orgId,amountMinor,feeMinor,review,reference}=input
 if(!Number.isSafeInteger(amountMinor)||amountMinor<=0||!Number.isSafeInteger(feeMinor)||feeMinor<0||feeMinor>amountMinor)throw new Error('Invalid receipt amounts')
 const lines:JournalLine[]=[
  {accountCode:'collections',orgScoped:false,direction:'DEBIT',amountMinor},
  ...(review?[{accountCode:'unallocated_receipts',orgScoped:false,direction:'CREDIT' as const,amountMinor}]:[
   {accountCode:'platform_fees',orgScoped:false,direction:'CREDIT' as const,amountMinor:feeMinor},
   {accountCode:'organizer_payable',orgScoped:true,direction:'CREDIT' as const,amountMinor:amountMinor-feeMinor},
  ]),
 ]
 const result=await postJournalInTransaction(tx,{idempotencyKey:(review?'order-receipt-review:':'order-payment:')+orderId+':'+attemptId,orgId,refType:review?'ADJUSTMENT':'ORDER_PAYMENT',refId:orderId,memo:(review?'Unallocated ticket receipt ':'Ticket sale ')+reference,createdBy:'system:fulfilment',lines})
 if(result.replay)throw new Error('Receipt journal already exists; reconcile historical state before posting.')
 return result.journalId
}
