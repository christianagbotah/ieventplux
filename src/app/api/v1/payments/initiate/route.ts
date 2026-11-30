import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors, rateLimit } from '@/server/api'
import { initiatePaymentForOrder } from '@/server/services/payments'
import {membershipFor,orgCan,platformCan} from '@/server/permissions'

/** POST /api/v1/payments/initiate — create a payment attempt + provider checkout. */
export async function POST(req: NextRequest) {
  return handle(async () => {
    await rateLimit(req, 'payments', 20, 60_000)
    const user = await requireUser()
    const body = await readJson<{ orderReference?: string }>(req)
    const result = await initiatePaymentForOrder(String(body.orderReference ?? ''), user.id)
    // Round 14: provider mode reflects the dynamic simulator gate (env or admin-saved creds).
    const { resolveSimulatorModes } = await import('@/server/hubtel/credentials')
    const modes = await resolveSimulatorModes()
    return jsonOk({
      ...result,
      simulatorNotice:
        result.provider === 'SIMULATOR'
          ? 'DEVELOPMENT SIMULATOR — no real money moves. Save Hubtel keys in Admin → Integrations (or set HUBTEL_CHECKOUT_CLIENT_ID/SECRET) to activate real checkout.'
          : null,
      providerMode: modes.paymentsSimulator ? 'simulated' : 'real',
    })
  })
}

export async function GET(req:NextRequest){
 return handle(async()=>{
  const user=await requireUser()
  const reference=new URL(req.url).searchParams.get('reference')
  if(!reference||reference.length>128)throw errors.badRequest('A valid reference is required.')
  const {db}=await import('@/lib/db')
  const attempt=await db.paymentAttempt.findUnique({where:{reference},select:{status:true,provider:true,amountMinor:true,currency:true,orderId:true,invoiceId:true}})
  if(!attempt)throw errors.notFound('Payment attempt not found.')
  const order=attempt.orderId?await db.order.findUnique({where:{id:attempt.orderId},select:{status:true,reference:true,userId:true,orgId:true}}):null
  const invoice=!attempt.orderId&&attempt.invoiceId?await db.invoice.findUnique({where:{id:attempt.invoiceId},select:{orgId:true,status:true,number:true}}):null
  const orgId=order?.orgId??invoice?.orgId
  const membership=orgId?await membershipFor(user.id,orgId):null
  const allowed=Boolean(orgId&&(platformCan(user.role,'admin:finance')||(order?.userId===user.id)||(membership&&orgCan(membership.role,order?'orders:view':'org:view_finance'))))
  if(!allowed)throw errors.notFound('Payment attempt not found.')
  return jsonOk({attempt:{status:attempt.status,provider:attempt.provider,amountMinor:attempt.amountMinor,currency:attempt.currency},order:order?{status:order.status,reference:order.reference}:null,invoice:invoice?{status:invoice.status,number:invoice.number}:null},{headers:{'Cache-Control':'private, no-store'}})
 })
}
