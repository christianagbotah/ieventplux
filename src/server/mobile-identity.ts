import { randomInt } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { errors } from './api'
import { hmacSign, safeEqual } from './auth'
import { env } from './env'
import { sendSms } from './hubtel/sms'
import { resolveHubtelCreds, smsSimulatorActive } from './hubtel/credentials'
import { smsTransportConfigValid } from './hubtel/sms-policy'
import { resolveSmtpConfig } from './communications-config'
import { mailTransportOptions } from './mail-transport-policy'
import { suppressQaExternalDelivery } from './qa-fixture-policy'

export type MobilePurpose = 'PHONE_SIGNUP' | 'PHONE_RESET' | 'PHONE_LINK' | 'EMAIL_LINK'
type Tx = Prisma.TransactionClient
const MAX_ATTEMPTS = 5
const WINDOW_MS = 10 * 60_000
export const mobileSignupEnabled = () => process.env.PHONE_IDENTITY_SIGNUP_ENABLED === '1'

function fingerprint(purpose: MobilePurpose, target: string, code: string, userId: string | null) {
  return hmacSign(env.appSecret, JSON.stringify(['mobile-identity-v1', purpose, target, userId, code]))
}

export async function ensureMobileSmsAvailable() {
  const creds = await resolveHubtelCreds()
  if (smsSimulatorActive(creds)) {
    if (!env.isProd) return true
    throw errors.unavailable('SMS_UNAVAILABLE', 'SMS verification is temporarily unavailable.')
  }
  if (!smsTransportConfigValid(creds.sms)) throw errors.unavailable('SMS_UNAVAILABLE', 'SMS verification is temporarily unavailable.')
  return false
}

export async function issueMobileCode(target: string, purpose: MobilePurpose, userId: string | null, simulate: boolean) {
  const channel = purpose==='EMAIL_LINK'?'EMAIL':'SMS'
  const now = new Date()
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
  const id = await db.$transaction(async tx => {
    // Serialize across IPs and app instances. The durable per-target and global
    // caps must still hold if the general web rate limiter fails open.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(55259186)`
    const cutoff = new Date(now.getTime() - WINDOW_MS)
    const recent = { channel, purpose: { in: channel==='EMAIL'?['EMAIL_LINK']:['PHONE_SIGNUP','PHONE_RESET','PHONE_LINK'] }, createdAt: { gt: cutoff } }
    if (await tx.contactVerification.count({ where: recent }) >= 100 ||
        await tx.contactVerification.count({ where: { ...recent, target } }) >= 3 ||
        await tx.contactVerification.count({ where: { ...recent, target, purpose, createdAt: { gt: new Date(now.getTime() - 60_000) } } })) return null
    await tx.contactVerification.updateMany({ where: { channel, target, purpose, userId, consumedAt: null }, data: { consumedAt: now } })
    return (await tx.contactVerification.create({ data: { channel, target, purpose, userId, codeHash: fingerprint(purpose,target,code,userId), expiresAt:new Date(now.getTime()+WINDOW_MS) } })).id
  })
  if (!id) return null
  if (simulate) return code
  try {
    if (!suppressQaExternalDelivery({ channel,target,userId })) {
      const body = `Your iEventPlux code is ${code}. It expires in 10 minutes. Do not share this code.`
      if (channel==='SMS') {
        const result = await sendSms({ to: target, body, purpose:'TRANSACTIONAL' })
        if (result.ok && result.provider === 'HUBTEL') return null
      } else {
        const smtp = await resolveSmtpConfig()
        if (smtp.configured) {
          const {createTransport} = await import('nodemailer')
          await createTransport(mailTransportOptions(smtp)).sendMail({from:smtp.from,to:target,subject:'Verify your iEventPlux email',text:body})
          return null
        }
      }
    }
  } catch { /* Keep the failure response independent of account existence. */ }
  await db.contactVerification.updateMany({ where:{id,consumedAt:null},data:{consumedAt:new Date()} })
  return null
}

// Invalid attempts commit their increment; a caller's successful account
// change and OTP consumption must both commit or both roll back.
export async function claimMobileCode(tx: Tx, target: string, purpose: MobilePurpose, submitted: unknown, userId: string | null) {
  if (typeof submitted !== 'string' || !/^\d{6}$/.test(submitted.trim())) return false
  const now = new Date()
  const where = {channel:purpose==='EMAIL_LINK'?'EMAIL':'SMS',target,purpose,userId,consumedAt:null,expiresAt:{gt:now}}
  const row = await tx.contactVerification.findFirst({where,orderBy:[{createdAt:'desc'},{id:'desc'}]})
  if (!row || row.attempts >= MAX_ATTEMPTS) return false
  const valid = safeEqual(row.codeHash,fingerprint(purpose,target,submitted.trim(),userId))
  const outcome = await tx.contactVerification.updateMany({where:{...where,id:row.id,attempts:{lt:MAX_ATTEMPTS}},data:{attempts:{increment:1},...(valid?{consumedAt:now}:{})}})
  return valid && outcome.count === 1
}
