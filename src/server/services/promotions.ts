import { db } from '../../lib/db'
import { errors } from '../api'
import {Prisma} from '@prisma/client'
import {createHash} from 'node:crypto'
import {PAID_PROMOTIONS_CERTIFIED,promotionCharge,validPromotionMoney} from '../promotion-billing-policy'

/**
 * Promotion campaigns with atomic budget enforcement.
 * Billing model: fixed CPM (configurable). Impression/click/conversion telemetry
 * carries unique dedup keys — duplicated events cannot charge twice, and the
 * budget decrement happens in the same transaction as the billing row insert.
 */

export interface TelemetryInput {
  campaignId: string
  kind: 'IMPRESSION' | 'CLICK' | 'CONVERSION'
  userId?: string | null
  dedupKey: string
}

export async function recordTelemetry(input: TelemetryInput): Promise<{ billed: boolean; reason?: string }> {
  // No real charge until certified delivery proof and funding are available.
  if(!PAID_PROMOTIONS_CERTIFIED)return {billed:false,reason:'billing_not_certified'}
  try{return await db.$transaction(async tx=>{
   // Serialize all delivery decisions for one campaign, including frequency caps.
   await tx.$queryRaw`SELECT id FROM "PromotionCampaign" WHERE id=${input.campaignId} FOR UPDATE`
   const campaign=await tx.promotionCampaign.findUnique({where:{id:input.campaignId}})
   if(!campaign)return {billed:false,reason:'not_found'}
   if(await tx.promotionDelivery.findUnique({where:{dedupKey:input.dedupKey}}))return {billed:false,reason:'duplicate'}
   const now=new Date(),decision=promotionCharge(campaign,input.kind,now)
   if(decision.reason)return {billed:false,reason:decision.reason}
   if(input.kind==='IMPRESSION'&&input.userId){
    const count=await tx.promotionDelivery.count({where:{campaignId:campaign.id,kind:'IMPRESSION',userId:input.userId,occurredAt:{gte:new Date(now.getTime()-86400000)}}})
    if(count>=campaign.frequencyCapPerDay)return {billed:false,reason:'frequency_cap'}
   }
   const amount=decision.amount
   await tx.promotionDelivery.create({data:{campaignId:campaign.id,kind:input.kind,userId:input.userId??null,dedupKey:input.dedupKey,billableMinor:amount,billed:amount>0}})
   if(amount)await tx.promotionCampaign.update({where:{id:campaign.id},data:{spentMinor:{increment:amount},...(campaign.spentMinor+amount===campaign.budgetMinor?{status:'COMPLETED'}:{})}})
   return {billed:amount>0}
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}catch(e){
   if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')return {billed:false,reason:'duplicate'}
   if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')return {billed:false,reason:'retry'}
   throw e
  }
}

/** Atomic bounded batch settlement: journal and exact delivery state commit together.
 * Existing unsettled charges require operator reconciliation before certification.
 */
export async function billPromotionSpend(campaignId:string){
 if(!PAID_PROMOTIONS_CERTIFIED)return
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "PromotionCampaign" WHERE id=${campaignId} FOR UPDATE`
  const campaign=await tx.promotionCampaign.findUnique({where:{id:campaignId}})
  if(!campaign)return
  const rows=await tx.promotionDelivery.findMany({where:{campaignId,billed:true,billableMinor:{gt:0},occurredAt:{lt:new Date(Date.now()-60000)}},orderBy:{id:'asc'},take:500,select:{id:true,billableMinor:true}})
  if(!rows.length)return
  const amount=rows.reduce((sum,r)=>sum+r.billableMinor,0)
  if(!validPromotionMoney(amount,1))throw Error('Invalid promotion settlement amount')
  const ids=rows.map(r=>r.id)
  const key='promotion-batch:'+createHash('sha256').update(JSON.stringify([campaignId,rows])).digest('hex')
  if(await tx.ledgerJournal.findUnique({where:{idempotencyKey:key}}))throw Error('Promotion batch requires reconciliation')
  // Accounts must be pre-provisioned and unambiguous; never create them in billing.
  const payable=await tx.ledgerAccount.findUnique({where:{orgId_code:{orgId:campaign.orgId,code:'organizer_payable'}}})
  const revenue=await tx.ledgerAccount.findMany({where:{orgId:null,code:'promotions_revenue'},take:2})
  if(!payable||revenue.length!==1||payable.type!=='LIABILITY'||revenue[0].type!=='REVENUE')throw Error('Promotion ledger accounts unavailable')
  const journal=await tx.ledgerJournal.create({data:{idempotencyKey:key,orgId:campaign.orgId,refType:'PROMOTION',refId:campaignId,memo:'Promotion spend '+campaign.name.slice(0,140),createdBy:'system:promotion'}})
  await tx.ledgerEntry.createMany({data:[{journalId:journal.id,accountId:payable.id,direction:'DEBIT',amountMinor:amount},{journalId:journal.id,accountId:revenue[0].id,direction:'CREDIT',amountMinor:amount}]})
  const changed=await tx.promotionDelivery.updateMany({where:{campaignId,id:{in:ids},billed:true},data:{billed:false}})
  if(changed.count!==rows.length)throw Error('Promotion batch changed')
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
}

export async function campaignMetrics(campaignId: string) {
  const [impressions, clicks, conversions, uniques] = await Promise.all([
    db.promotionDelivery.count({ where: { campaignId, kind: 'IMPRESSION' } }),
    db.promotionDelivery.count({ where: { campaignId, kind: 'CLICK' } }),
    db.promotionDelivery.count({ where: { campaignId, kind: 'CONVERSION' } }),
    db.promotionDelivery.groupBy({ by: ['userId'], where: { campaignId, kind: 'IMPRESSION', userId: { not: null } } }),
  ])
  return { impressions, clicks, conversions, uniqueUsers: uniques.length, ctr: impressions ? ((clicks / impressions) * 100).toFixed(2) + '%' : '0.00%' }
}

export async function createCampaign(params: {
  orgId: string
  eventId: string
  name: string
  budgetMinor: number
  cpmMinor: number
  startsAt: Date
  endsAt: Date
  targeting: { cities?: string[]; categories?: string[]; interests?: string[] }
  createdBy: string
}) {
  if (!PAID_PROMOTIONS_CERTIFIED) throw errors.unavailable('PROMOTION_NOT_CERTIFIED','Paid promotions are not available yet.')
  if (!validPromotionMoney(params.budgetMinor,500)||!validPromotionMoney(params.cpmMinor,100)) throw errors.badRequest('Invalid promotion budget or CPM.')
  if (params.budgetMinor < 500) throw errors.badRequest('Minimum boost budget is ₵5.00.')
  if (params.endsAt <= params.startsAt) throw errors.badRequest('End date must be after start date.')
  const event = await db.event.findUnique({ where: { id: params.eventId } })
  if (!event || event.orgId !== params.orgId) throw errors.notFound('Event not found for this organization.')
  const campaign = await db.promotionCampaign.create({
    data: {
      orgId: params.orgId,
      eventId: params.eventId,
      name: params.name.slice(0, 120),
      budgetMinor: params.budgetMinor,
      cpmMinor: params.cpmMinor,
      status: 'SCHEDULED',
      targeting: JSON.stringify(params.targeting),
      startsAt: params.startsAt,
      endsAt: params.endsAt,
    },
  })
  return campaign
}
