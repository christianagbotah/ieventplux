import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors } from '@/server/api'
import { db } from '@/lib/db'
import { membershipFor, orgCan } from '@/server/permissions'
import { paymentReference } from '@/server/ids'
import { env } from '@/server/env'
import { initiateCheckout } from '@/server/hubtel/payments'
import {randomUUID} from 'node:crypto'
import {isQaFixtureId,QA_MONEY_BLOCKED} from '@/server/qa-fixture-policy'

/**
 * POST /api/v1/subscriptions/purchase — buy/renew a plan.
 * Creates a DUE invoice + payment attempt through the same Hubtel checkout path
 * as ticket orders (callback → worker → activateSubscription + SUBSCRIPTION journal).
 * Auto-renewal is intentionally NOT implemented: it requires an officially supported
 * provider flow with customer consent — organizers renew explicitly with reminders.
 */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser()
    const body = await readJson<{ orgId?: string; planId?: string }>(req)
    const orgId = String(body.orgId ?? '')
    const planId = String(body.planId ?? '')
    const membership = await membershipFor(user.id, orgId)
    if (!membership || !orgCan(membership.role, 'org:manage')) throw errors.forbidden('Plan changes require an organization admin role.')
    const plan = await db.subscriptionPlan.findUnique({ where: { id: planId } })
    if (!plan || !plan.active) throw errors.notFound('Plan not found.')
    if (plan.priceMinor <= 0) {
      const { activateSubscription } = await import('@/server/services/subscriptions')
      const result = await activateSubscription(orgId, planId)
      return jsonOk({ activated: true, free: true, currentPeriodEnd: result.currentPeriodEnd })
    }

    if(isQaFixtureId(orgId)||isQaFixtureId(user.id))throw errors.forbidden(QA_MONEY_BLOCKED)
    if(plan.currency!=='GHS'||!Number.isSafeInteger(plan.priceMinor)||plan.priceMinor<=0||!Number.isSafeInteger(plan.billingPeriodDays)||plan.billingPeriodDays<1||plan.billingPeriodDays>366)throw errors.badRequest('Invalid subscription pricing configuration.')
    const { resolveHubtelCreds, paymentsSimulatorActive } = await import('@/server/hubtel/credentials')
    const creds=await resolveHubtelCreds()
    const provider=paymentsSimulatorActive(creds)?'SIMULATOR':'HUBTEL'
    if(provider==='HUBTEL'&&(!creds.checkout.clientId||!creds.checkout.clientSecret))throw errors.unavailable('CHECKOUT_UNAVAILABLE','Paid subscription checkout is unavailable.')
    const prepared=await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${orgId} FOR UPDATE`
      const org=await tx.organization.findUnique({where:{id:orgId}})
      if(!org||org.deletedAt||org.status!=='ACTIVE')throw errors.forbidden('An active organization is required.')
      const fresh=await tx.subscriptionPlan.findUnique({where:{id:planId}})
      if(!fresh||!fresh.active||fresh.priceMinor!==plan.priceMinor||fresh.currency!==plan.currency||fresh.billingPeriodDays!==plan.billingPeriodDays)throw errors.conflict('Plan pricing changed. Refresh and retry.')
      const outstanding=await tx.invoice.findMany({where:{orgId,orderId:null,status:'DUE'},select:{id:true,number:true,amountMinor:true,purchasePlanId:true}})
      const attempt=await tx.paymentAttempt.findFirst({where:{invoiceId:{in:outstanding.map(i=>i.id)},orderId:null,status:{in:['INITIATED','REDIRECTED','PENDING','UNKNOWN','SUCCESS']}},orderBy:{initiatedAt:'desc'}})
      if(attempt){
        const invoice=outstanding.find(i=>i.id===attempt.invoiceId)!
        if(invoice.purchasePlanId===plan.id&&attempt.checkoutUrl&&['REDIRECTED','PENDING'].includes(attempt.status)&&Date.now()-attempt.initiatedAt.getTime()<30*60000)return {invoice,attempt,existing:true as const}
        throw errors.conflict('A subscription payment is unresolved. Contact finance or refresh after reconciliation; do not pay again.')
      }
      const invoice=await tx.invoice.create({data:{orgId,number:'INV-'+randomUUID().replaceAll('-','').toUpperCase(),description:plan.name+' plan ('+plan.billingPeriodDays+' days)',amountMinor:plan.priceMinor,currency:plan.currency,status:'DUE',purchasePlanId:plan.id,purchasePeriodDays:plan.billingPeriodDays}})
      const reference=paymentReference(invoice.number.replace(/[^A-Z0-9]/g,''),1)
      const next=await tx.paymentAttempt.create({data:{invoiceId:invoice.id,attemptNo:1,provider,reference,status:'INITIATED',amountMinor:invoice.amountMinor,currency:invoice.currency}})
      return {invoice,attempt:next,existing:false as const}
    })
    const {invoice,attempt}=prepared
    if(prepared.existing)return jsonOk({invoice:{id:invoice.id,number:invoice.number,amountMinor:invoice.amountMinor},checkoutUrl:attempt.checkoutUrl,provider:attempt.provider,existing:true})
    const reference=attempt.reference
    const result = await initiateCheckout(
      {
        reference,
        description: `iEventPlux ${plan.name} subscription`,
        amountMinor: plan.priceMinor,
        currency: plan.currency,
        callbackUrl: `${env.appUrl}/api/v1/payments/callback`,
        returnUrl: `${env.appUrl}/api/v1/payments/return/${reference}`,
        cancellationUrl: `${env.appUrl}/api/v1/payments/return/${reference}?cancelled=1`,
        buyerEmail: user.email,
      },
      creds,
    )
    if (!result.ok) {
      await db.paymentAttempt.updateMany({where:{id:attempt.id,status:'INITIATED'},data:{status:'UNKNOWN',failureReason:'Checkout initiation outcome unresolved; reconcile before retry.'}})
      throw errors.unavailable('PAYMENT_INITIATION_FAILED', `Could not start checkout: ${result.error}`)
    }
    const checkoutUrl = provider === 'SIMULATOR' ? `/api/v1/payments/simulator/${reference}` : (result.checkoutUrl as string)
    await db.paymentAttempt.updateMany({where:{id:attempt.id,status:{in:['INITIATED','PENDING']}},data:{checkoutUrl,status:'REDIRECTED',redirectedAt:new Date(),providerToken:result.token??reference}})
    return jsonOk({ invoice: { id: invoice.id, number: invoice.number, amountMinor: invoice.amountMinor }, checkoutUrl, provider, simulated: provider === 'SIMULATOR' })
  })
}

/** GET /api/v1/subscriptions/plans */
export async function GET(req: NextRequest) {
  return handle(async () => {
    void req
    const plans = await db.subscriptionPlan.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } })
    return jsonOk({ items: plans.map((p) => ({ ...p, entitlements: JSON.parse(p.entitlements || '{}') })) })
  })
}
