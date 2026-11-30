import { db } from '../lib/db'
import type {Prisma} from '@prisma/client'
import {validateJournalAmounts,journalLineIdentity,type LedgerLine} from './ledger-line-policy'

/**
 * Balanced, append-only financial ledger.
 *  - Every money effect is a LedgerJournal with ≥2 LedgerEntry lines; debits == credits.
 *  - Idempotency: each journal carries a unique idempotency key; replays are no-ops.
 *  - Corrections post reversal journals; settled history is never edited or deleted.
 * Money model (see docs/PAYMENTS_AND_SETTLEMENTS.md):
 *  - collections (asset, platform)     : money collected from buyers
 *  - organizer_payable (liability, org): net amount owed to the organizer
 *  - platform_fees (revenue, platform) : commission income
 *  - processing_fees (expense, platform): informational payment-processing cost
 *  - payouts_clearing (liability, platform): payout in flight
 *  - subscriptions_revenue / promotions_revenue (revenue, platform)
 *  - adjustments (equity-style, platform): operational adjustments
 */

export type EntryDirection = 'DEBIT' | 'CREDIT'

export interface JournalLine {
  accountCode: string
  orgScoped: boolean // true → the organization's account with this code; false → platform account
  direction: EntryDirection
  amountMinor: number
}

export const ORG_ACCOUNT_DEFS = [
  { code: 'organizer_payable', type: 'LIABILITY', name: 'Organizer payable' },
] as const

export const PLATFORM_ACCOUNT_DEFS = [
  { code: 'collections', type: 'ASSET', name: 'Collections clearing' },
  { code: 'platform_fees', type: 'REVENUE', name: 'Ticket commission revenue' },
  { code: 'processing_fees', type: 'EXPENSE', name: 'Payment processing costs' },
  { code: 'payouts_clearing', type: 'LIABILITY', name: 'Payouts in flight' },
  { code: 'subscriptions_revenue', type: 'REVENUE', name: 'Subscription revenue' },
  { code: 'promotions_revenue', type: 'REVENUE', name: 'Promotion revenue' },
  { code: 'refunds_clearing', type: 'ASSET', name: 'Refunds clearing' },
  { code: 'adjustments', type: 'EXPENSE', name: 'Operational adjustments' },
  { code: 'unallocated_receipts', type: 'LIABILITY', name: 'Unallocated customer receipts' },
] as const

async function accountId(tx:Prisma.TransactionClient,orgId:string|null,code:string):Promise<string>{
 const def=(orgId?ORG_ACCOUNT_DEFS:PLATFORM_ACCOUNT_DEFS).find(d=>d.code===code)
 if(!def)throw new Error('Unknown ledger account.')
 // Same namespace used by atomic ticket receipt posting. One platform
 // account per code even though PostgreSQL UNIQUE permits repeated NULLs.
 const scope=orgId??'platform'
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('ticket-receipt-account:' || ${scope}),hashtext(${code}))`
 const accounts=await tx.ledgerAccount.findMany({where:{orgId,code},take:2})
 if(accounts.length>1)throw new Error('Duplicate ledger accounts require reconciliation.')
 const account=accounts[0]??await tx.ledgerAccount.create({data:{orgId,code,type:def.type,name:def.name,currency:'GHS'}})
 if(account.type!==def.type||account.currency!=='GHS')throw new Error('Invalid ledger account configuration.')
 return account.id
}
export async function ensureOrgAccounts(orgId:string){
 await db.$transaction(async tx=>{for(const def of [...ORG_ACCOUNT_DEFS].sort((a,b)=>a.code.localeCompare(b.code)))await accountId(tx,orgId,def.code)})
}
export async function ensurePlatformAccounts(){
 await db.$transaction(async tx=>{for(const def of [...PLATFORM_ACCOUNT_DEFS].sort((a,b)=>a.code.localeCompare(b.code)))await accountId(tx,null,def.code)})
}

export interface PostJournalInput {
  idempotencyKey: string
  orgId?: string | null
  refType: 'ORDER_PAYMENT' | 'REFUND' | 'PAYOUT' | 'PAYOUT_REVERSAL' | 'SUBSCRIPTION' | 'PROMOTION' | 'ADJUSTMENT'
  refId: string
  memo: string
  createdBy: string
  lines: JournalLine[]
}

type ResolvedJournal=Omit<PostJournalInput,'lines'>&{lines:LedgerLine[]}
/** All callers use one idempotency lock, verify replay identity and validate
 * account scope. No journal is committed separately from its entries. */
export async function postResolvedJournal(tx:Prisma.TransactionClient,input:ResolvedJournal){
 validateJournalAmounts(input.lines)
 if(!input.idempotencyKey||!input.refId||!input.createdBy)throw new Error('Invalid journal identity.')
 const lines=input.lines.filter(l=>l.amountMinor>0)
 const ids=[...new Set(lines.map(l=>l.accountId))]
 const accounts=await tx.ledgerAccount.findMany({where:{id:{in:ids}}})
 if(accounts.length!==ids.length||accounts.some(a=>a.currency!=='GHS'||(a.orgId!==null&&a.orgId!==(input.orgId??null))))throw new Error('Invalid ledger account scope.')
 await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('ledger-journal'),hashtext(${input.idempotencyKey}))`
 const existing=await tx.ledgerJournal.findUnique({where:{idempotencyKey:input.idempotencyKey},include:{entries:true}})
 if(existing){
  if(existing.orgId!==(input.orgId??null)||existing.refType!==input.refType||existing.refId!==input.refId||journalLineIdentity(existing.entries.map(e=>({...e,direction:e.direction as EntryDirection})))!==journalLineIdentity(lines))throw new Error('Journal idempotency key conflicts with recorded financial effect.')
  return {journalId:existing.id,replay:true}
 }
 const journal=await tx.ledgerJournal.create({data:{idempotencyKey:input.idempotencyKey,orgId:input.orgId??null,refType:input.refType,refId:input.refId,memo:input.memo.slice(0,200),createdBy:input.createdBy}})
 await tx.ledgerEntry.createMany({data:lines.map(l=>({...l,journalId:journal.id}))})
 return {journalId:journal.id,replay:false}
}
export async function postJournalInTransaction(tx:Prisma.TransactionClient,input:PostJournalInput){
 validateJournalAmounts(input.lines)
 if(input.lines.some(l=>l.orgScoped&&!input.orgId))throw new Error('Missing organization ledger scope.')
 const lines:LedgerLine[]=[]
 for(const line of [...input.lines].filter(l=>l.amountMinor>0).sort((a,b)=>((a.orgScoped?input.orgId??'':'').localeCompare(b.orgScoped?input.orgId??'':''))||a.accountCode.localeCompare(b.accountCode))){
  const id=await accountId(tx,line.orgScoped?input.orgId!:null,line.accountCode)
  lines.push({accountId:id,direction:line.direction,amountMinor:line.amountMinor})
 }
 return postResolvedJournal(tx,{...input,lines})
}
export async function postJournal(input:PostJournalInput){
 return db.$transaction(tx=>postJournalInTransaction(tx,input),{maxWait:10000,timeout:30000})
}
export async function reverseJournal(originalJournalId:string,idempotencyKey:string,memo:string,createdBy:string){
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "LedgerJournal" WHERE "id"=${originalJournalId} FOR UPDATE`
  const original=await tx.ledgerJournal.findUniqueOrThrow({where:{id:originalJournalId},include:{entries:true}})
  if(original.status==='REVERSED'){
   if(!original.reversedBy)throw new Error('Original reversal link requires reconciliation.')
   return {journalId:original.reversedBy,replay:true}
  }
  if(original.status!=='POSTED'||!original.entries.length)throw new Error('Journal is not reversible.')
  const lines:LedgerLine[]=original.entries.map(e=>{
   if(e.direction!=='DEBIT'&&e.direction!=='CREDIT')throw new Error('Invalid original journal direction.')
   return {accountId:e.accountId,direction:e.direction==='DEBIT'?'CREDIT':'DEBIT',amountMinor:e.amountMinor}
  })
  const posted=await postResolvedJournal(tx,{idempotencyKey,orgId:original.orgId,refType:'ADJUSTMENT',refId:original.id,memo:'Reversal: '+memo,createdBy,lines})
  await tx.ledgerJournal.update({where:{id:original.id},data:{status:'REVERSED',reversedBy:posted.journalId}})
  return posted
 },{maxWait:10000,timeout:30000})
}
export async function postJournalByAccountIds(input:ResolvedJournal){
 return db.$transaction(tx=>postResolvedJournal(tx,input),{maxWait:10000,timeout:30000})
}

export async function accountBalanceMinor(orgId: string | null, code: string): Promise<number> {
  const account = orgId
    ? await db.ledgerAccount.findUnique({ where: { orgId_code: { orgId, code } } })
    : await db.ledgerAccount.findFirst({ where: { orgId: null, code } })
  if (!account) return 0
  const agg = await db.ledgerEntry.aggregate({
    where: { accountId: account.id },
    _sum: { amountMinor: true },
  })
  // Directional balance: assets/expenses increase with debits; liabilities/revenue with credits.
  const rows = await db.ledgerEntry.groupBy({ by: ['direction'], where: { accountId: account.id }, _sum: { amountMinor: true } })
  const debit = rows.find((r) => r.direction === 'DEBIT')?._sum.amountMinor ?? 0
  const credit = rows.find((r) => r.direction === 'CREDIT')?._sum.amountMinor ?? 0
  void agg
  if (account.type === 'ASSET' || account.type === 'EXPENSE') return debit - credit
  return credit - debit
}

export async function orgFinanceSummary(orgId: string) {
  const [payable, holds, payoutTotals, orderAgg, refundAgg] = await Promise.all([
    accountBalanceMinor(orgId, 'organizer_payable'),
    db.settlementHold.findMany({ where: { orgId, releasedAt: null } }),
    db.payout.groupBy({ by: ['status'], where: { orgId }, _sum: { amountMinor: true } }),
    db.order.groupBy({ by: ['status'], where: { orgId }, _sum: { totalMinor: true, platformFeeMinor: true } }),
    db.refundCase.groupBy({ by: ['status'], where: { order: { orgId } }, _count: true }),
  ])
  const holdTotal = holds.reduce((s, h) => s + h.amountMinor, 0)
  const completed = payoutTotals.find((p) => p.status === 'PAID')?._sum.amountMinor ?? 0
  const inFlight = payoutTotals
    .filter((p) => ['REQUESTED', 'APPROVED', 'SUBMITTED'].includes(p.status))
    .reduce((s, p) => s + (p._sum.amountMinor ?? 0), 0)
  const grossSales = orderAgg.find((o) => o.status === 'PAID')?._sum.totalMinor ?? 0
  const fees = orderAgg.find((o) => o.status === 'PAID')?._sum.platformFeeMinor ?? 0
  const refunded = refundAgg.find((r) => r.status === 'PROCESSED')?._count ?? 0
  return {
    grossSalesMinor: grossSales,
    platformFeesMinor: fees,
    netSalesMinor: grossSales - fees,
    refundsCount: refunded,
    pendingSettlementMinor: Math.max(0, payable),
    settlementHoldsMinor: holdTotal,
    availablePayoutMinor: Math.max(0, payable - holdTotal),
    payoutsInFlightMinor: inFlight,
    payoutsCompletedMinor: completed,
  }
}
