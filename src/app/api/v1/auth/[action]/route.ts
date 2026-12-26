import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, rateLimit, errors, requireSession } from '@/server/api'
import { db } from '@/lib/db'
import {accountSessionSnapshot} from '@/server/account-session-overview'
import { createSession, setSessionCookie, hashPassword, verifyPassword, getSession, clearSessionCookie, touchSession, elevateSession, sha256 } from '@/server/auth'
import { otpCode } from '@/server/ids'
import { audit } from '@/server/audit'
import { queueMessage } from '@/server/services/notify'
import { env } from '@/server/env'
import { resolveSmtpConfig } from '@/server/communications-config'
import { verificationEmailBody } from '@/server/email-verification'

import { normalizeIdentityPhone, parseRegistrationContacts, canUseMobileIdentity, canUseEmailIdentity, canAddSignInContact } from '@/server/identity-contact'
import { claimMobileCode, ensureMobileSmsAvailable, issueMobileCode, mobileSignupEnabled } from '@/server/mobile-identity'

type RouteContext = { params: Promise<{ action: string }> }

export async function GET(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { action } = await ctx.params
    if (action === 'signup-options') return jsonOk({ mobileSignup: mobileSignupEnabled() }, {headers:{'Cache-Control':'no-store'}})
    if (action === 'me') {
      const session = await getSession()
      if (!session) return jsonOk({ user: null },{headers:{'Cache-Control':'private, no-store'}})
      await touchSession(session.sessionId)
      const { membershipsOf } = await import('@/server/permissions')
      const memberships = await membershipsOf(session.user.id)
      return jsonOk({ user: session.user, memberships },{headers:{'Cache-Control':'private, no-store'}})
    }
    if (action === 'sessions') {
      const {user,sessionId}=await requireSession()
      const expected=req.nextUrl.searchParams.get('expectedUserId')
      if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh sign-in sessions.')
      const snapshot=await accountSessionSnapshot(user.id,sessionId)
      if(!snapshot)throw errors.unauthorized()
      // Preserve the legacy session identifier for existing revoke-session callers,
      // but omit raw IP and user-agent data. The settings overview needs neither.
      const items=snapshot.items.map((item,i)=>({...item,id:snapshot.rows[i]!.id,elevated:Boolean(snapshot.rows[i]!.elevatedAt&&Date.now()-snapshot.rows[i]!.elevatedAt!.getTime()<600000)}))
      return jsonOk({items,total:snapshot.total,page:1,pageSize:50,hasMore:snapshot.hasMore},{headers:{'Cache-Control':'private, no-store'}})
    }
    throw errors.notFound('Unknown auth endpoint.')
  })
}

export async function POST(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { action } = await ctx.params

    if (action === 'phone-signup-code') {
      if (!mobileSignupEnabled()) throw errors.unavailable('SMS_UNAVAILABLE', 'Mobile signup is not available yet.')
      await rateLimit(req, 'mobile-signup', 6, 10 * 60_000)
      const body = await readJson<{ phone?: string }>(req)
      const target = normalizeIdentityPhone(body.phone)
      if (!target) throw errors.badRequest('Enter a valid mobile number.')
      const simulate = await ensureMobileSmsAvailable()
      const existing = await db.user.findFirst({where:{OR:[{phone:target},{verifiedIdentityPhone:target}]},select:{id:true}})
      const code = existing ? null : await issueMobileCode(target,'PHONE_SIGNUP',null,simulate)
      return jsonOk({ok:true, ...(simulate && code ? {devVerificationCode:code} : {})})
    }

    if (action === 'register') {
      await rateLimit(req, 'auth', 10, 60_000)
      const body = await readJson<{ email?: string; password?: string; displayName?: string; phone?: string; phoneCode?: string; marketingSms?: boolean }>(req)
      const mobileEnabled = mobileSignupEnabled()
      const contacts = mobileEnabled ? parseRegistrationContacts(body) : null
      const email = mobileEnabled ? contacts?.email ?? null : String(body.email ?? '').trim().toLowerCase()
      const phone = mobileEnabled ? contacts?.phone ?? null : body.phone ? String(body.phone).trim() : null
      const verifyPhone = mobileEnabled && phone !== null
      const password = String(body.password ?? '')
      const displayName = String(body.displayName ?? '').trim()
      if (mobileEnabled ? !contacts : !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw errors.badRequest(mobileEnabled ? 'Enter a valid email address, mobile number, or both.' : 'Enter a valid email address.')
      }
      if (password.length < 8) throw errors.badRequest('Password must be at least 8 characters.')
      if (displayName.length < 2) throw errors.badRequest('Enter your full name.')
      const existing = await db.user.findFirst({ where: { OR: [...(email ? [{email}] : []), ...(phone ? [{phone}] : [])] } })
      if (existing) throw errors.conflict('An account with this email or phone already exists. Try signing in.')
      // Do not leave a half-created account if verification or consent storage fails:
      // the account, code and marketing preference are committed atomically.
      const code = otpCode()
      const passwordHash = await hashPassword(password)
      let user: Awaited<ReturnType<typeof db.user.create>> | null
      try {
        user = await db.$transaction(async (tx) => {
          if (verifyPhone && !(await claimMobileCode(tx,phone,'PHONE_SIGNUP',body.phoneCode,null))) return null
          const created = await tx.user.create({
            data: {
              email,
              passwordHash,
              displayName,
              phone,
              verifiedIdentityPhone: verifyPhone ? phone : null,
              phoneVerifiedAt: verifyPhone ? new Date() : null,
              notifPrefs: JSON.stringify({ email: Boolean(email), sms: Boolean(phone), push: false, marketing: Boolean(body.marketingSms) }),
            },
          })
          if (email) await tx.contactVerification.create({
            data: { userId: created.id, channel: 'EMAIL', target: email, codeHash: sha256(code), purpose: 'VERIFY', expiresAt: new Date(Date.now() + 30 * 60_000) },
          })
          if (phone && body.marketingSms) {
            await tx.consent.upsert({
              where: { target_channel_scope: { target: phone, channel: 'SMS', scope: 'MARKETING' } },
              create: { userId: created.id, channel: 'SMS', target: phone, scope: 'MARKETING', source: 'signup' },
              update: { grantedAt: new Date(), revokedAt: null },
            })
          }
          return created
        })
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
          throw errors.conflict('An account with this email or phone already exists. Try signing in or resetting your password.')
        }
        throw error
      }
      if (!user) throw errors.badRequest('Invalid or expired mobile verification code.')
      // Verification delivery is not essential for creating an account. Keep the
      // real status honest when SMTP is disabled or the outbox cannot be queued.
      let verificationQueued = false
      if (email) try {
        await queueMessage({ channel: 'EMAIL', target: email, userId: user.id, template: 'verify_email', subject: 'Verify your iEventPlux account', body: verificationEmailBody(env.appUrl, code), purpose: 'TRANSACTIONAL' })
        verificationQueued = (await resolveSmtpConfig()).configured
      } catch (error) {
        console.error('[auth.register] could not queue verification email', error instanceof Error ? error.name : 'unknown error')
      }
      let devCode: string | null = null
      if (!env.isProd && email) devCode = code
      const { token, expiresAt } = await createSession(user.id, req.headers.get('x-forwarded-for') ?? undefined, req.headers.get('user-agent') ?? undefined)
      await setSessionCookie(token, expiresAt)
      await audit({ actorUserId: user.id, actorLabel: email ?? undefined, action: 'auth.register', entityType: 'User', entityId: user.id })
      return jsonOk({ user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role, phone:user.phone, phoneVerifiedAt:user.verifiedIdentityPhone === user.phone && user.phoneVerifiedAt ? user.phoneVerifiedAt.toISOString() : null }, devVerificationCode: devCode, verificationEmailAvailable: verificationQueued, devNote: devCode ? 'DEV ONLY: verification code exposed because SMTP is not configured.' : null })
    }

    if (action === 'login') {
      await rateLimit(req, 'auth', 10, 60_000)
      const body = await readJson<{ email?: string; identifier?: string; password?: string }>(req)
      const email = String(body.identifier ?? body.email ?? '').trim().toLowerCase()
      const phone = normalizeIdentityPhone(email)
      const candidate = await db.user.findUnique({ where: phone ? {verifiedIdentityPhone:phone} : {email} })
      const allowedContact = phone ? canUseMobileIdentity(candidate,phone) : canUseEmailIdentity(candidate)
      const user = allowedContact ? candidate : null
      if (!user || user.deletedAt || user.status !== 'ACTIVE') throw errors.unauthorized('Invalid email, mobile number, or password.')
      const ok = await verifyPassword(String(body.password ?? ''), user.passwordHash)
      if (!ok) {
        await audit({ actorLabel: user.email ?? undefined, action: 'auth.login_failed', entityType: 'User', entityId: user.id, ip: req.headers.get('x-forwarded-for') })
        throw errors.unauthorized('Invalid email, mobile number, or password.')
      }
      const { token, expiresAt } = await createSession(user.id, req.headers.get('x-forwarded-for') ?? undefined, req.headers.get('user-agent') ?? undefined)
      await setSessionCookie(token, expiresAt)
      await audit({ actorUserId: user.id, actorLabel: user.email ?? undefined, action: 'auth.login', entityType: 'User', entityId: user.id })
      const { membershipsOf } = await import('@/server/permissions')
      return jsonOk({ user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role, avatarUrl: user.avatarUrl, bannerUrl:user.bannerUrl, bio:user.bio, city:user.city, phone:user.phone, emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null, phoneVerifiedAt:user.verifiedIdentityPhone === user.phone && user.phoneVerifiedAt ? user.phoneVerifiedAt.toISOString() : null }, memberships: await membershipsOf(user.id) })
    }

    if (action === 'logout') {
      const session = await getSession()
      if (session) {
        await db.session.update({ where: { id: session.sessionId }, data: { revokedAt: new Date() } })
      }
      await clearSessionCookie()
      return jsonOk({ ok: true })
    }

    if (action === 'elevate') {
      await rateLimit(req, 'elevate', 5, 60_000)
      const session = await getSession()
      if (!session) throw errors.unauthorized()
      const body = await readJson<{ password?: string; expectedUserId?: string }>(req)
      if(body.expectedUserId!==undefined&&body.expectedUserId!==session.user.id)throw errors.conflict('The signed-in account changed.')
      const user = await db.user.findUnique({ where: { id: session.user.id } })
      if (!user || !(await verifyPassword(String(body.password ?? ''), user.passwordHash))) throw errors.unauthorized('Incorrect password.')
      await elevateSession(session.sessionId)
      return jsonOk({ elevated: true })
    }

    if (action === 'verify-contact') {
      await rateLimit(req, 'verify', 10, 60_000)
      const user = await requireUser()
      const body = await readJson<{ channel?: string; code?: string; expectedUserId?: string }>(req)
      if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('The signed-in account changed.')
      const channel = body.channel === 'SMS' ? 'SMS' : 'EMAIL'
      if (channel === 'EMAIL' && user.emailVerifiedAt) return jsonOk({ verified: true, channel })
      const target = channel === 'SMS' ? user.phone : user.email
      if (!target) throw errors.badRequest('No contact on file for that channel.')
      const record = await db.contactVerification.findFirst({
        where: { userId: user.id, channel, target, purpose: 'VERIFY', consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      })
      if (!record) throw errors.badRequest('No active verification code. Request a new one.')
      if (record.attempts >= 5) throw errors.rateLimited('Too many attempts. Request a new code.')
      const matches = record.codeHash === sha256(String(body.code ?? '').trim())
      const now = new Date()
      const claimed = await db.$transaction(async (tx) => {
        const result = await tx.contactVerification.updateMany({
          where: { id: record.id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
          data: { attempts: { increment: 1 }, ...(matches ? { consumedAt: now } : {}) },
        })
        if (matches && result.count === 1) {
          const updated = await tx.user.updateMany({
            where: { id: user.id, status: 'ACTIVE', deletedAt: null, ...(channel === 'SMS' ? { phone: target } : { email: target }) },
            data: channel === 'SMS' ? { phoneVerifiedAt: now } : { emailVerifiedAt: now },
          })
          if (updated.count !== 1) throw errors.conflict('Your contact changed. Request a new code.')
        }
        return result.count === 1
      })
      if (!claimed) throw errors.badRequest('This code is no longer active. Request a new one.')
      if (!matches) throw errors.badRequest('Incorrect code.')
      return jsonOk({ verified: true, channel })
    }

    if (action === 'resend-code') {
      await rateLimit(req, 'verify', 5, 60_000)
      const user = await requireUser()
      const body=await readJson<{expectedUserId?:string}>(req)
      if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('The signed-in account changed.')
      if (!user.email) throw errors.badRequest('No email address is on this account.')
      const emailTarget = user.email
      if (user.emailVerifiedAt) return jsonOk({ queued: false, alreadyVerified: true })
      if (env.isProd && !(await resolveSmtpConfig()).configured) throw errors.unavailable('EMAIL_UNAVAILABLE', 'Email delivery is currently unavailable. Please try again later or contact support.')
      const code = otpCode()
      await db.$transaction(async (tx) => {
        await tx.contactVerification.updateMany({ where: { userId: user.id, channel: 'EMAIL', purpose: 'VERIFY', consumedAt: null }, data: { consumedAt: new Date() } })
        await tx.contactVerification.create({ data: { userId: user.id, channel: 'EMAIL', target: emailTarget, codeHash: sha256(code), purpose: 'VERIFY', expiresAt: new Date(Date.now() + 30 * 60_000) } })
      })
      await queueMessage({ channel: 'EMAIL', target: emailTarget, userId: user.id, template: 'verify_email', subject: 'Your new iEventPlux code', body: verificationEmailBody(env.appUrl, code), purpose: 'TRANSACTIONAL' })
      return jsonOk({ queued: true, devVerificationCode: env.isProd ? null : code })
    }

    if (action === 'password-reset') {
      await rateLimit(req, 'pwreset', 5, 60_000)
      const body = await readJson<{ email?: string; identifier?: string }>(req)
      const email = String(body.identifier ?? body.email ?? '').trim().toLowerCase()
      const phone = normalizeIdentityPhone(email)
      if (phone) {
        const simulate = await ensureMobileSmsAvailable()
        const user = await db.user.findUnique({where:{verifiedIdentityPhone:phone}})
        const code = user && canUseMobileIdentity(user,phone) ? await issueMobileCode(phone,'PHONE_RESET',user.id,simulate) : null
        return jsonOk({ok:true,...(simulate && code ? {devResetCode:code}: {})})
      }
      const user = await db.user.findUnique({ where: { email } })
      // Always respond ok (no account enumeration).
      if (user && canUseEmailIdentity(user)) {
        const code = otpCode()
        await db.$transaction(async tx => {
          // Keep exactly one usable email reset challenge per account, even
          // when multiple app instances receive simultaneous reset requests.
          const lockKey = 'email-password-reset:' + user.id
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
          const now = new Date()
          const scope = { userId: user.id, channel: 'EMAIL', target: email, purpose: 'PASSWORD_RESET' }
          await tx.contactVerification.updateMany({ where: { ...scope, consumedAt: null }, data: { consumedAt: now } })
          await tx.contactVerification.create({ data: { ...scope, codeHash: sha256(code), expiresAt: new Date(now.getTime() + 30 * 60_000) } })
        })
        await queueMessage({ channel: 'EMAIL', target: email, userId: user.id, template: 'password_reset', subject: 'Reset your iEventPlux password', body: `Your password reset code is ${code}. It expires in 30 minutes. If you did not request this, ignore this message.`, purpose: 'TRANSACTIONAL' })
        return jsonOk({ ok: true, devResetCode: env.isProd ? null : code, devNote: env.isProd ? null : 'DEV ONLY: reset code exposed because SMTP is not configured.' })
      }
      return jsonOk({ ok: true })
    }

    if (action === 'password-reset-confirm') {
      await rateLimit(req, 'pwreset', 10, 60_000)
      const body = await readJson<{ email?: string; identifier?: string; code?: string; password?: string }>(req)
      const email = String(body.identifier ?? body.email ?? '').trim().toLowerCase()
      const password = String(body.password ?? '')
      if (password.length < 8) throw errors.badRequest('Password must be at least 8 characters.')
      const phone = normalizeIdentityPhone(email)
      if (phone) {
        const user = await db.user.findUnique({where:{verifiedIdentityPhone:phone}})
        if (!user || !canUseMobileIdentity(user,phone)) throw errors.badRequest('Invalid or expired reset code.')
        const passwordHash = await hashPassword(password)
        const done = await db.$transaction(async tx => {
          if (!(await claimMobileCode(tx,phone,'PHONE_RESET',body.code,user.id))) return false
          const result = await tx.user.updateMany({where:{id:user.id,verifiedIdentityPhone:phone,phone,phoneVerifiedAt:{not:null},status:'ACTIVE',role:'USER',deletedAt:null},data:{passwordHash}})
          if (result.count !== 1) throw errors.badRequest('Invalid or expired reset code.')
          await tx.session.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:new Date()}})
          return true
        })
        if (!done) throw errors.badRequest('Invalid or expired reset code.')
        await audit({actorUserId:user.id,action:'auth.password_reset',entityType:'User',entityId:user.id})
        return jsonOk({ok:true})
      }
      const record = await db.contactVerification.findFirst({
        where: { channel: 'EMAIL', target: email, purpose: 'PASSWORD_RESET', consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      })
      if (!record || record.codeHash !== sha256(String(body.code ?? '').trim())) throw errors.badRequest('Invalid or expired reset code.')
      const user = await db.user.findUnique({ where: { email } })
      if (!user || !canUseEmailIdentity(user)) throw errors.badRequest('Invalid or expired reset code.')
      const passwordHash = await hashPassword(password)
      await db.$transaction(async tx=>{
        const now = new Date()
        const claimed = await tx.contactVerification.updateMany({
          where:{id:record.id,userId:user.id,consumedAt:null,expiresAt:{gt:now}},
          data:{consumedAt:now},
        })
        if(claimed.count!==1)throw errors.badRequest('Invalid or expired reset code.')
        const changed = await tx.user.updateMany({
          where:{id:user.id,email,status:'ACTIVE',deletedAt:null,OR:[{verifiedIdentityPhone:null},{emailVerifiedAt:{not:null}}]},
          data:{passwordHash},
        })
        if(changed.count!==1)throw errors.badRequest('Invalid or expired reset code.')
        await tx.session.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:now}})
      })
      await audit({ actorUserId: user.id, actorLabel: email, action: 'auth.password_reset', entityType: 'User', entityId: user.id })
      return jsonOk({ ok: true })
    }

    if (action === 'revoke-session') {
      const user = await requireUser()
      const body = await readJson<{ sessionId?: string }>(req)
      const target = await db.session.findUnique({ where: { id: String(body.sessionId ?? '') } })
      if (!target || target.userId !== user.id) throw errors.notFound('Session not found.')
      await db.session.update({ where: { id: target.id }, data: { revokedAt: new Date() } })
      return jsonOk({ ok: true })
    }

    if (action === 'revoke-all-sessions') {
      const user = await requireUser()
      await db.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } })
      await clearSessionCookie()
      return jsonOk({ ok: true })
    }

    if (action === 'link-contact-code' || action === 'link-contact-confirm') {
      if (!mobileSignupEnabled()) throw errors.unavailable('CONTACT_LINK_UNAVAILABLE','Adding a sign-in contact is not available yet.')
      const {user} = await requireSession()
      await rateLimit(req, 'link-contact:'+user.id, 8, 10 * 60_000)
      const body = await readJson<{expectedUserId?:string;channel?:string;target?:string;password?:string;code?:string}>(req)
      if(body.expectedUserId!==user.id) throw errors.conflict('The signed-in account changed.')
      const channel = body.channel==='SMS'?'SMS':body.channel==='EMAIL'?'EMAIL':null
      const parsed = channel==='EMAIL'?parseRegistrationContacts({email:body.target}):null
      const target = channel==='EMAIL'?parsed?.email:normalizeIdentityPhone(body.target)
      if(!channel||!target)throw errors.badRequest('Enter a valid email address or mobile number.')
      const purpose = channel==='SMS'?'PHONE_LINK':'EMAIL_LINK'
      const account=await db.user.findUnique({where:{id:user.id}})
      if(!account||!canAddSignInContact(account,channel)) throw errors.conflict('That sign-in contact cannot be added to this account.')
      if(!(await verifyPassword(String(body.password??''),account.passwordHash)))throw errors.unauthorized('Incorrect password.')
      if(action==='link-contact-code'){
        const occupied=await db.user.findFirst({where:{id:{not:user.id},...(channel==='SMS'?{OR:[{phone:target},{verifiedIdentityPhone:target}]}:{email:target})},select:{id:true}})
        if(channel==='EMAIL' && env.isProd && !(await resolveSmtpConfig()).configured) throw errors.unavailable('EMAIL_UNAVAILABLE','Email delivery is temporarily unavailable.')
        const simulate=channel==='SMS'?await ensureMobileSmsAvailable():!env.isProd
        const code=occupied?null:await issueMobileCode(target,purpose,user.id,simulate)
        return jsonOk({ok:true,...(simulate&&code?{devVerificationCode:code}:{})})
      }
      const now=new Date()
      let done:boolean
      try {
        done=await db.$transaction(async tx=>{
          if(!(await claimMobileCode(tx,target,purpose,body.code,user.id)))return false
          const result=await tx.user.updateMany({
            where:{id:user.id,passwordHash:account.passwordHash,role:'USER',status:'ACTIVE',deletedAt:null,...(channel==='SMS'?{verifiedIdentityPhone:null,email:{not:null}}:{email:null,verifiedIdentityPhone:{not:null}})},
            data:channel==='SMS'?{phone:target,verifiedIdentityPhone:target,phoneVerifiedAt:now}:{email:target,emailVerifiedAt:now},
          })
          if(result.count!==1)throw errors.conflict('This sign-in contact cannot be added. Reload the settings.')
          return true
        })
      } catch (error) {
        if(error&&typeof error==='object'&&'code'in error&&error.code==='P2002')throw errors.conflict('This sign-in contact cannot be added.')
        throw error
      }
      if(!done)throw errors.badRequest('Invalid or expired verification code.')
      await audit({actorUserId:user.id,action:'auth.link_contact',entityType:'User',entityId:user.id,after:{channel}})
      return jsonOk({verified:true,channel})
    }

    if (action === 'profile') {
      const user = await requireUser()
      const body = await readJson<{ displayName?: string; phone?: string; city?: string; country?: string; timezone?: string; notifPrefs?: Record<string, boolean>; expectedUserId?:string; bio?: string }>(req)
      if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('The signed-in account changed.')
      const data: Record<string, unknown> = {}
      if (body.displayName) data.displayName = String(body.displayName).slice(0, 80)
      if (body.bio !== undefined) data.bio = String(body.bio ?? '').slice(0, 300)
      if (body.city !== undefined) data.city = String(body.city ?? '').slice(0, 60)
      if (body.country) data.country = String(body.country).slice(0, 2).toUpperCase()
      if (body.timezone) data.timezone = String(body.timezone).slice(0, 60)
      const patch=body.notifPrefs
      if(patch!==undefined&&(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.entries(patch).some(([k,v])=>!['email','sms','push','marketing'].includes(k)||typeof v!=='boolean')))throw errors.badRequest('Invalid notification preferences.')
      await db.$transaction(async tx=>{
        if(body.phone !== undefined){
          const account = await tx.user.findUniqueOrThrow({where:{id:user.id},select:{phone:true,verifiedIdentityPhone:true}})
          const proposed = body.phone ? String(body.phone).slice(0,24) : null
          if (proposed !== account.phone && (!account.verifiedIdentityPhone || normalizeIdentityPhone(proposed) !== account.verifiedIdentityPhone)) {
            if(account.verifiedIdentityPhone) throw errors.badRequest('The verified mobile sign-in number cannot be changed from profile settings.')
            data.phone = proposed
            data.phoneVerifiedAt = null
            await tx.contactVerification.updateMany({where:{userId:user.id,channel:'SMS',consumedAt:null},data:{consumedAt:new Date()}})
          }
        }
        if(patch&&Object.keys(patch).length){
          const current=await tx.user.findUniqueOrThrow({where:{id:user.id},select:{notifPrefs:true}})
          let prior:Record<string,unknown>={}
          try{const parsed=JSON.parse(current.notifPrefs);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))prior=parsed}catch{}
          data.notifPrefs=JSON.stringify({...prior,...patch})
        }
        await tx.user.update({ where: { id: user.id }, data })
        if(patch?.push===false){
          await tx.pushInstallation.updateMany({where:{session:{userId:user.id},revokedAt:null},data:{revokedAt:new Date(),leaseUntil:null}})
        }
      },{isolationLevel:"Serializable"})
      return jsonOk({ ok: true })
    }

    throw errors.notFound('Unknown auth endpoint.')
  })
}
