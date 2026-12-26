import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import {operationalReadAllowed,auditSummarySelect,deliverySummarySelect,outboxSummarySelect,adminLogPage} from '@/server/admin-operational-policy'
import { moderationActions, moderationStatus } from '@/server/moderation-decision-policy'
import { handle, jsonOk, requireUser, readJson, errors, rateLimit, sanitizeText, jsonList, pagination } from '@/server/api'
import { db } from '@/lib/db'
import { platformCan } from '@/server/permissions'
import { integrationStatuses, envValidation, env } from '@/server/env'
import { resolvedProviderValidation } from '@/server/provider-health'
import { sweepOnce } from '@/server/jobs/handlers'
import { parseEvidence } from '@/server/kyc-storage'
import { missingKycRequirements } from '@/server/kyc-requirements'

/**
 * Platform administration API (staff-only, narrowly scoped, audited):
 *
 * GET  overview | users | orgs | events | moderation | fees | plans | payments | refunds | payouts | sms | audit | integrations | outbox | settings | categories | ops
 * POST orgs/:id/verify | events/:id/suspend | moderation/:id/action | fees | plans | payouts/:id/submit|paid|fail | refunds/:id/process|approve|reject | settings | sweeps/:kind | categories (create) | categories/:id/update|delete | ops/check (run the health cycle now)
 */
type RouteContext = { params: Promise<{ sections: string[] }> }

export async function GET(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { sections } = await ctx.params
    const [root] = sections
    const user = await requireUser()
    if (!platformCan(user.role, 'admin:console')) throw errors.forbidden('Platform administration access required.')
    if(!operationalReadAllowed(user.role,root))throw errors.forbidden('Super administrator role required for operational data.')
    const url = new URL(req.url)
    const expected=url.searchParams.get('expectedUserId')
    if(expected!==null&&expected!==user.id)throw errors.conflict('Your account changed. Refresh the administration workspace.')

    if (root === 'overview') {
      const [users, orgs, events, orders, tickets, broadcasts, payouts, refundCases, reports, smsPending, exceptions, revenue, fees] = await Promise.all([
        db.user.count(),
        db.organization.count({ where: { deletedAt: null } }),
        db.event.count({ where: { deletedAt: null } }),
        db.order.count(),
        db.ticket.count(),
        db.liveBroadcast.count(),
        db.payout.count({ where: { status: 'REQUESTED' } }),
        db.refundCase.count({ where: { status: 'REQUESTED' } }),
        db.moderationReport.count({ where: { status: 'OPEN' } }),
        db.messageDelivery.count({ where: { status: { in: ['QUEUED', 'ACCEPTED'] } } }),
        db.paymentAttempt.count({ where: { OR:[{status:{in:['UNKNOWN','EXCEPTION_REVIEW']}},{failureReason:{startsWith:'REVIEW:'}}] } }),
        db.order.aggregate({ where: { status: 'PAID' }, _sum: { totalMinor: true } }),
        db.order.aggregate({ where: { status: 'PAID' }, _sum: { platformFeeMinor: true } }),
      ])
      const trends = await db.order.groupBy({ by: ['status'], _count: true })
      return jsonOk({
        counts: { users, orgs, events, orders, tickets, broadcasts, payoutsPending: payouts, refundsPending: refundCases, reportsOpen: reports, smsPending, paymentExceptions: exceptions },
        grossVolumeMinor: revenue._sum.totalMinor ?? 0,
        platformRevenueMinor: fees._sum.platformFeeMinor ?? 0,
        orderStatuses: trends,
      })
    }

    if (root === 'users') {
      if (!platformCan(user.role, 'admin:users')) throw errors.forbidden('Support role required.')
      const { page, pageSize, offset } = pagination(req, 25, 100)
      const q = url.searchParams.get('q')?.trim().slice(0,254)
      const {normalizeIdentityPhone}=await import('@/server/identity-contact')
      const canonical=q?normalizeIdentityPhone(q):null
      const status=url.searchParams.get('status')
      const where = {...(status==='ACTIVE'||status==='SUSPENDED'?{status}:{}),...(q?{OR:[{email:{contains:q.toLowerCase()}},{displayName:{contains:q,mode:'insensitive' as const}},{phone:{contains:q}},...(canonical?[{verifiedIdentityPhone:canonical}]:[])]}:{})}
      const items = await db.user.findMany({ where, select: { id: true, email: true, displayName: true, role: true, status: true, city: true, country: true, createdAt: true, phone: true }, orderBy: { createdAt: 'desc' }, skip: offset, take: pageSize })
      const total = await db.user.count({ where })
      return jsonList(items, total, page, pageSize)
    }

    if (root === 'orgs') {
      const { page, pageSize, offset } = pagination(req, 25, 100)
      const items = await db.organization.findMany({
        select: {
          id: true, name: true, slug: true, orgType: true, status: true, city: true,
          logoUrl: true, address: true, contactEmail: true, contactPhone: true,
          website: true, mapsUrl: true, verifiedAt: true,
          verification: { select: { status: true, submittedAt: true, evidence: platformCan(user.role, 'admin:finance') } },
          _count: { select: { events: true, memberships: true } },
        },
        orderBy: { createdAt: 'desc' }, skip: offset, take: pageSize,
      })
      const total = await db.organization.count()
      // Raw identity evidence and uploader identifiers must never be returned
      // inside the broad admin organization list, even to finance reviewers.
      const safeItems = items.map((org) => {
        const { verification, ...safeOrg } = org
        return {
          ...safeOrg,
          verification: verification ? {
            status: verification.status,
            submittedAt: verification.submittedAt,
            ...(platformCan(user.role, 'admin:finance') ? {
              evidenceCount: parseEvidence(verification.evidence).filter((item) => item.type === 'kyc').length,
            } : {}),
          } : null,
        }
      })
      return jsonList(safeItems, total, page, pageSize)
    }

    if (root === 'events') {
      const { page, pageSize, offset } = pagination(req, 25, 100)
      const status = url.searchParams.get('status')
      const where: Record<string, unknown> = { deletedAt: null }
      if (status && status !== 'ALL') where.status = status
      const items = await db.event.findMany({ where, include: { org: { select: { name: true, slug: true } }, _count: { select: { tickets: true } } }, orderBy: { createdAt: 'desc' }, skip: offset, take: pageSize })
      const total = await db.event.count({ where })
      return jsonList(items, total, page, pageSize)
    }

    if (root === 'moderation' && sections[1] && sections[2] === 'attachment') {
      if (!platformCan(user.role, 'admin:moderate')) throw errors.forbidden('Moderator role required.')
      await rateLimit(req, 'direct-message-evidence-file', 15, 60_000)
      const { downloadReportedAttachment } = await import('@/server/services/direct-moderation')
      const file = await downloadReportedAttachment(sections[1], user)
      return new NextResponse(new Uint8Array(file.bytes), {headers: {'Cache-Control':'private, no-store','Content-Type':file.mime,'Content-Length':String(file.size),'Content-Disposition':'attachment; filename="'+file.filename+'"','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}})
    }

    if (root === 'moderation' && sections[1] && sections[2] === 'message') {
      if (!platformCan(user.role, 'admin:moderate')) throw errors.forbidden('Moderator role required.')
      await rateLimit(req, 'direct-message-evidence', 30, 60_000)
      const { viewReportedMessage } = await import('@/server/services/direct-moderation')
      return jsonOk(await viewReportedMessage(sections[1], user), { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (root === 'moderation') {
      if (!platformCan(user.role, 'admin:moderate')) throw errors.forbidden('Moderator role required.')
      const items = await db.moderationReport.findMany({ where: { status: { in: ['OPEN', 'REVIEWING'] },targetType:{not:'JOB_LISTING'} }, select:{id:true,targetType:true,targetId:true,reason:true,details:true,status:true,createdAt:true,reviewedAt:true,reporter:{select:{displayName:true}}}, orderBy: [{createdAt:'asc'},{id:'asc'}], take: 100 })
      return jsonOk({ items:items.map(r=>({...r,actions:moderationActions(r.targetType,r.status)})) },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'fees') {
      const items = await db.feeVersion.findMany({ orderBy: { version: 'desc' } })
      return jsonOk({ items })
    }

    if (root === 'plans') {
      const items = await db.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' } })
      return jsonOk({ items })
    }

    if (root === 'payments') {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required.')
      const status = url.searchParams.get('status')
      const where: Record<string, unknown> = {}
      if(status==='REVIEW')where.failureReason={startsWith:'REVIEW:'}
      else if(status&&status!=='ALL')where.status=status
      const items = await db.paymentAttempt.findMany({ where, include: { order: { select: { reference: true, status: true, buyerEmail: true, eventId: true, exceptionReason: true } } }, orderBy: { initiatedAt: 'desc' }, take: 100 })
      const providerEvents = await db.providerEvent.findMany({ orderBy: { receivedAt: 'desc' }, take: 50 })
      return jsonOk({ items, providerEvents },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'refunds') {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required.')
      const items = await db.refundCase.findMany({ include: { order: { select: { reference: true, status: true, totalMinor: true, event: { select: { title: true } } } } }, orderBy: { createdAt: 'asc' }, take: 100 })
      return jsonOk({ items })
    }

    if (root === 'payouts') {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required.')
      const items = await db.payout.findMany({ include: { org: { select: { name: true, slug: true } } }, orderBy: { createdAt: 'asc' }, take: 100 })
      return jsonOk({ items })
    }

    if (root === 'sms') {
      const { smsSimulatorActive, resolveHubtelCreds } = await import('@/server/hubtel/credentials')
      const creds = await resolveHubtelCreds()
      const configured = Boolean(creds.sms.clientId && creds.sms.clientSecret && creds.sms.senderId)
      const page=adminLogPage(url.searchParams)
      if(!page)throw errors.badRequest('Invalid log page.')
      const rows=await db.messageDelivery.findMany({select:deliverySummarySelect,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:page.offset,take:page.pageSize+1})
      return jsonOk({ items:rows.slice(0,page.pageSize),page:page.page,pageSize:page.pageSize,hasMore:rows.length>page.pageSize,mode: smsSimulatorActive(creds) ? 'simulated' : configured ? 'real' : 'unavailable' },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'audit') {
      const page=adminLogPage(url.searchParams)
      if(!page)throw errors.badRequest('Invalid audit page.')
      const rows=await db.auditLog.findMany({select:auditSummarySelect,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:page.offset,take:page.pageSize+1})
      return jsonOk({items:rows.slice(0,page.pageSize),page:page.page,pageSize:page.pageSize,hasMore:rows.length>page.pageSize},{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'integrations') {
      const integrations = await integrationStatuses()
      const validation = resolvedProviderValidation(envValidation(), integrations)
      return jsonOk({ integrations, validation },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'smtp') {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required to view mail settings.')
      const { resolveSmtpConfig, smtpAdminView } = await import('@/server/communications-config')
      return jsonOk({ smtp: smtpAdminView(await resolveSmtpConfig()) }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (root === 'sms-configuration') {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required to view SMS credentials.')
      const { resolveHubtelCreds, maskSecret } = await import('@/server/hubtel/credentials')
      const creds = await resolveHubtelCreds()
      return jsonOk({ sms: {
        provider: 'HUBTEL', configured: Boolean(creds.sms.clientId && creds.sms.clientSecret && creds.sms.senderId),
        senderIdMasked: maskSecret(creds.sms.senderId), clientIdMasked: maskSecret(creds.sms.clientId),
        secretSaved: Boolean(creds.sms.clientSecret), source: creds.sources.sms,
      } }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (root === 'hubtel') {
      // Masked credential view + last connection probe (secrets never leave the server).
      const { resolveHubtelCreds, hubtelCredentialsView, readLastProbe } = await import('@/server/hubtel/credentials')
      const creds = await resolveHubtelCreds()
      return jsonOk({ credentials: hubtelCredentialsView(creds), lastProbe: await readLastProbe() },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'outbox') {
      const items = await db.outboxJob.findMany({select:outboxSummarySelect, orderBy: [{ status: 'asc' }, { runAt: 'asc' }], take: 100 })
      const byStatus = await db.outboxJob.groupBy({ by: ['status'], _count: true })
      return jsonOk({ items, byStatus },{headers:{'Cache-Control':'private, no-store'}})
    }

    if (root === 'settings') {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required to view settings.')
      // NEVER expose Hubtel secrets, SMTP passwords or provider tokens via
      // the generic platform-settings API, even to super administrators.
      const { DEFAULT_SETTINGS } = await import('@/server/settings')
      const keys = Object.keys(DEFAULT_SETTINGS)
      const items = await db.platformSetting.findMany({ where: { key: { in: keys } } })
      return jsonOk({ items }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (root === 'categories') {
      // R31: taxonomy management — every category carries its true usage count
      // (ALL non-deleted events, not just public ones: admins act on reality).
      const items = await db.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })
      const counts = await db.event.groupBy({ by: ['categorySlug'], where: { deletedAt: null }, _count: true })
      return jsonOk({ items: items.map((c) => ({ ...c, eventCount: counts.find((x) => x.categorySlug === c.slug)?._count ?? 0 })) })
    }

    if (root === 'ledger') {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required.')
      const accounts = await db.ledgerAccount.findMany({ include: { _count: { select: { entries: true } } } })
      const journals = await db.ledgerJournal.findMany({ orderBy: { createdAt: 'desc' }, take: 40, include: { entries: { include: { account: true } } } })
      return jsonOk({ accounts, journals })
    }

    if (root === 'ops') {
      // R32: uptime history, transition-based alerts and the backup trail —
      // written by the ops monitor loop (scripts/monitor.ts) and the backup
      // script (scripts/backup.ts); the "Run check now" POST reuses the same
      // runner. Uptime percentages are honest: null until a first check exists.
      const targets = ['app', 'worker', 'realtime', 'database', 'storage'] as const
      const since24h = new Date(Date.now() - 86_400_000)
      const since7d = new Date(Date.now() - 7 * 86_400_000)
      const perTarget = await Promise.all(
        targets.map(async (target) => {
          const [last, up24, total24, up7, total7] = await Promise.all([
            db.opsCheck.findFirst({ where: { target }, orderBy: { checkedAt: 'desc' } }),
            db.opsCheck.count({ where: { target, checkedAt: { gte: since24h }, status: 'UP' } }),
            db.opsCheck.count({ where: { target, checkedAt: { gte: since24h } } }),
            db.opsCheck.count({ where: { target, checkedAt: { gte: since7d }, status: 'UP' } }),
            db.opsCheck.count({ where: { target, checkedAt: { gte: since7d } } }),
          ])
          return {
            target,
            status: last?.status ?? 'UNKNOWN',
            lastCheckedAt: last?.checkedAt ?? null,
            latencyMs: last?.latencyMs ?? null,
            detail: last?.detail ?? null,
            uptime24h: total24 > 0 ? Math.round((up24 / total24) * 100) : null,
            uptime7d: total7 > 0 ? Math.round((up7 / total7) * 100) : null,
          }
        }),
      )
      const [alerts, backups, latestSweep] = await Promise.all([
        db.opsAlert.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
        db.backupRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10 }),
        db.opsCheck.findFirst({ orderBy: { checkedAt: 'desc' } }),
      ])
      return jsonOk({
        targets: perTarget,
        alerts,
        backups: backups.map((b) => ({ ...b, bytes: b.bytes.toString() })),
        lastCheckedAt: latestSweep?.checkedAt ?? null,
        commands: {
          monitor: 'bun run ops:monitor (loop) · bun run ops:monitor -- --once',
          backup: 'bun run ops:backup',
        },
      })
    }

    throw errors.notFound('Unknown admin section.')
  })
}

export async function POST(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { sections } = await ctx.params
    const [root, id, op] = sections
    const user = await requireUser()
    const body = await readJson<Record<string, unknown>>(req).catch(() => ({}) as Record<string, unknown>)

    // ── Organizer verification (paid selling gate) ─────────────────────────
    if (root === 'orgs' && id && op === 'verify') {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required for verification decisions.')
      const decision = body.decision === 'APPROVE' ? 'APPROVED' : body.decision === 'REJECT' ? 'REJECTED' : null
      if (!decision) throw errors.badRequest('decision must be APPROVE or REJECT.')
      const notes = sanitizeText(body.notes, 500)
      if (decision === 'APPROVED' && body.reviewerAttested !== true) {
        throw errors.badRequest('Confirm that you personally inspected the identity documents, selfie and organization records before approval.')
      }
      if (decision === 'REJECTED' && notes.trim().length < 10) {
        throw errors.badRequest('Explain the rejection in at least 10 characters so the organizer can correct the issue.')
      }
      // Atomic state transition: a concurrent upload/revocation cannot turn an
      // invalid evidence set into an approved organization or vice versa.
      await db.$transaction(async (tx) => {
        const v = await tx.organizerVerification.findUnique({ where: { orgId: id } })
        const organization = await tx.organization.findUnique({ where: { id }, select: { orgType: true, status: true, deletedAt: true } })
        if (!v || !organization || organization.deletedAt) throw errors.notFound('Verification case not found.')
        if (organization.status === 'SUSPENDED') throw errors.conflict('Suspended organizations require a separate reinstatement review.')
        if (v.status === 'APPROVED') throw errors.conflict('Verification is already approved.')
        if (decision === 'APPROVED') {
          const evidence = parseEvidence(v.evidence).filter((entry) => entry.type === 'kyc')
          const missing = missingKycRequirements(organization.orgType, evidence)
          if (missing.length > 0) {
            throw errors.badRequest('Missing required verification documents: ' + missing.map((item) => item.label).join(', ') + '. Upload and inspect all items before approval.')
          }
          // A provider failure is not an automatic permanent ban, but a reviewer
          // must explicitly document why the manual evidence overcomes it.
          const lastProvider = await tx.kycProviderJob.findFirst({ where: { orgId: id }, orderBy: { createdAt: 'desc' }, select: { state: true } })
          if (lastProvider && lastProvider.state !== 'CLEAR' && notes.trim().length < 20) {
            throw errors.badRequest('Latest automated identity check is ' + lastProvider.state + '. Provide at least 20 characters explaining your manual verification override.')
          }
        }
        const changed = await tx.organizerVerification.updateMany({
          where: { id: v.id, status: v.status, evidence: v.evidence },
          data: { status: decision, reviewerId: user.id, decidedAt: new Date(), notes: notes || v.notes },
        })
        if (changed.count !== 1) throw errors.conflict('Verification documents changed while reviewing. Refresh and inspect the latest evidence.')
        await tx.organization.update({ where: { id }, data: { status: decision === 'APPROVED' ? 'ACTIVE' : 'PENDING_VERIFICATION', verifiedAt: decision === 'APPROVED' ? new Date() : null } })
      })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: `org.verify.${decision.toLowerCase()}`, entityType: 'Organization', entityId: id })
      const org = await db.organization.findUnique({ where: { id } })
      if (org) {
        const { notifyUser } = await import('@/server/services/notify')
        await notifyUser({ userId: org.ownerId, type: 'VERIFICATION', title: decision === 'APPROVED' ? 'Organization verified' : 'Verification declined', body: decision === 'APPROVED' ? 'You can now sell paid tickets and receive payouts.' : sanitizeText(body.notes, 300) || 'Please review the requirements and resubmit.', link: '#/organizer?tab=settings' }).catch(() => {})
      }
      return jsonOk({ status: decision })
    }

    if (root === 'orgs' && id && op === 'suspend') {
      if (!platformCan(user.role, 'admin:moderate')) throw errors.forbidden('Moderator role required.')
      const org = await db.organization.update({ where: { id }, data: { status: 'SUSPENDED' } })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'org.suspend', entityType: 'Organization', entityId: id })
      void org
      return jsonOk({ suspended: true })
    }

    if (root === 'events' && id && op === 'suspend') {
      if (!platformCan(user.role, 'admin:moderate')) throw errors.forbidden('Moderator role required.')
      await db.event.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: sanitizeText(body.reason, 300) || 'Suspended by platform moderation.' } })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'event.suspend', entityType: 'Event', entityId: id })
      return jsonOk({ suspended: true })
    }

    if (root === 'moderation' && id && op === 'action') {
      if (!platformCan(user.role, 'admin:moderate')) throw errors.forbidden('Moderator role required.')
      if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the review queue.')
      const action = String(body.action ?? '')
      if (!['DISMISS', 'REVIEWING', 'REMOVE_CONTENT', 'SUSPEND_USER'].includes(action)) throw errors.badRequest('Invalid moderation action.')
      const report = await db.moderationReport.findUnique({ where: { id } })
      if (!report) throw errors.notFound('Report not found.')
      if (report.targetType === 'JOB_LISTING') throw errors.badRequest('Use the dedicated vacancy review workspace for this report.')
      if (report.targetType === 'DIRECT_MESSAGE') {
        const { resolveReportedMessage } = await import('@/server/services/direct-moderation')
        return jsonOk(await resolveReportedMessage(id, user, action, sanitizeText(body.note, 500)), { headers: { 'Cache-Control': 'private, no-store' } })
      }
      await rateLimit(req, 'moderation-decision', 30, 60_000)
      if(!moderationActions(report.targetType,report.status).includes(action))throw errors.conflict('Decision unavailable for this report. Refresh the queue.')
      const note=sanitizeText(body.note,500)
      if((action==='REMOVE_CONTENT'||action==='SUSPEND_USER')&&(!note||note.length<10))throw errors.badRequest('Enter a review reason of at least 10 characters.')
      try{
        const result=await db.$transaction(async tx=>{
          const current=await tx.moderationReport.findUnique({where:{id}})
          if(!current||!moderationActions(current.targetType,current.status).includes(action))throw errors.conflict('Report changed. Refresh the queue.')
          if(current.reporterId===user.id)throw errors.forbidden('An independent reviewer must decide your own report.')
          const now=new Date()
          if(action==='REMOVE_CONTENT'){
            let changed:{count:number}
            if(current.targetType==='EVENT')changed=await tx.event.updateMany({where:{id:current.targetId,deletedAt:null,status:{not:'CANCELLED'}},data:{status:'CANCELLED',cancelReason:note}})
            else if(current.targetType==='COMMENT')changed=await tx.comment.updateMany({where:{id:current.targetId,status:{not:'REMOVED'}},data:{status:'REMOVED'}})
            else if(current.targetType==='BROADCAST')changed=await tx.liveBroadcast.updateMany({where:{id:current.targetId,status:{in:['SCHEDULED','LIVE']}},data:{status:'ENDED',endedAt:now}})
            else throw errors.badRequest('Unsupported content target.')
            if(!changed.count)throw errors.conflict('Reported content is unavailable or already removed.')
          }
          if(action==='SUSPEND_USER'){
            const changed=await tx.user.updateMany({where:{id:current.targetId,role:'USER',status:'ACTIVE',deletedAt:null},data:{status:'SUSPENDED'}})
            if(!changed.count)throw errors.conflict('This account cannot be suspended through a report.')
            await tx.session.updateMany({where:{userId:current.targetId,revokedAt:null},data:{revokedAt:now}})
          }
          const status=moderationStatus(action)
          const changed=await tx.moderationReport.updateMany({where:{id,status:current.status},data:{status,reviewerId:user.id,reviewedAt:now,resolutionNote:note||action}})
          if(changed.count!==1)throw errors.conflict('Report changed. Refresh the queue.')
          await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:(user.email ?? "user:"+user.id).slice(0,120),action:'moderation.'+action.toLowerCase(),entityType:'ModerationReport',entityId:id}})
          return {status}
        },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
        return jsonOk(result,{headers:{'Cache-Control':'private, no-store'}})
      }catch(e){if(e&&typeof e==='object'&&'code'in e&&String(e.code)==='P2034')throw errors.conflict('Report changed. Refresh the queue.');throw e}
    }

    if (root === 'fees' && !id) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required for fee changes.')
      await rateLimit(req, 'fees', 10, 60_000)
      const latest = await db.feeVersion.findFirst({ orderBy: { version: 'desc' } })
      const version = (latest?.version ?? 0) + 1
      const fee = await db.feeVersion.create({
        data: {
          version,
          name: sanitizeText(body.name, 80) || `Fee schedule v${version}`,
          ticketCommissionPct: Math.max(0, Math.min(3000, Math.round(Number(body.ticketCommissionPct ?? 500)))),
          processingFeePct: Math.max(0, Math.min(1000, Math.round(Number(body.processingFeePct ?? 195)))),
          smsRateMinor: Math.max(1, Math.round(Number(body.smsRateMinor ?? 5))),
          createdBy: user.id,
        },
      })
      await db.feeVersion.updateMany({ where: { version: { not: version } }, data: { active: false } })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'fees.create', entityType: 'FeeVersion', entityId: fee.id, after: fee })
      return jsonOk({ fee })
    }

    if (root === 'plans' && !id) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required for plan changes.')
      const code = sanitizeText(body.code, 12).toUpperCase()
      if (!['BASIC', 'PRO', 'ORG'].includes(code)) throw errors.badRequest('Plan code must be BASIC, PRO or ORG (editable labels).')
      const plan = await db.subscriptionPlan.upsert({
        where: { code },
        create: {
          code,
          name: sanitizeText(body.name, 60) || code,
          description: sanitizeText(body.description, 300) || null,
          priceMinor: Math.max(0, Math.round(Number(body.priceMinor ?? 0))),
          billingPeriodDays: Math.max(7, Math.round(Number(body.billingPeriodDays ?? 30))),
          entitlements: JSON.stringify(body.entitlements ?? {}),
        },
        update: {
          name: sanitizeText(body.name, 60) || undefined,
          description: sanitizeText(body.description, 300) || undefined,
          priceMinor: body.priceMinor !== undefined ? Math.max(0, Math.round(Number(body.priceMinor))) : undefined,
          entitlements: body.entitlements !== undefined ? JSON.stringify(body.entitlements) : undefined,
        },
      })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'plans.update', entityType: 'SubscriptionPlan', entityId: plan.id, after: plan })
      return jsonOk({ plan })
    }

    if (root === 'payouts' && id) {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required.')
      const {requireElevated}=await import('@/server/api')
      await requireElevated()
      const { approvePayout, submitPayout, markPayoutPaid, failPayout } = await import('@/server/services/refunds')
      if (op === 'approve') {
        await approvePayout(id, user.id)
        const { audit } = await import('@/server/audit')
        await audit({ actorUserId: user.id, actorLabel: user.email, action: 'payout.approve', entityType: 'Payout', entityId: id })
        return jsonOk({ approved: true })
      }
      if (op === 'submit') {
        const result = await submitPayout(id)
        return jsonOk(result)
      }
      if (op === 'paid') {
        await markPayoutPaid(id)
        const { audit } = await import('@/server/audit')
        await audit({ actorUserId: user.id, actorLabel: user.email, action: 'payout.mark_paid', entityType: 'Payout', entityId: id })
        return jsonOk({ paid: true })
      }
      if (op === 'fail') {
        await failPayout(id, sanitizeText(body.reason, 300) || 'Provider reported failure')
        return jsonOk({ failed: true })
      }
      throw errors.badRequest('Invalid payout operation.')
    }

    if (root === 'refunds' && id) {
      if (!platformCan(user.role, 'admin:finance')) throw errors.forbidden('Finance administrator role required.')
      const rc = await db.refundCase.findUnique({ where: { id } })
      if (!rc) throw errors.notFound('Refund case not found.')
      if (op === 'approve') {
        const {approveRefund}=await import('@/server/services/refunds')
        return jsonOk(await approveRefund(id,user.id))
      }
      if (op === 'reject') {
        const {rejectRefund}=await import('@/server/services/refunds')
        return jsonOk(await rejectRefund(id,user.id,sanitizeText(body.note,300)||'Rejected by finance review.'))
      }
      if (op === 'process') {
        // Privileged financial action — requires recent password re-authentication.
        const { requireElevated } = await import('@/server/api')
        const elevatedUser = await requireElevated()
        const { processRefund } = await import('@/server/services/refunds')
        const result = await processRefund(id, elevatedUser.id)
        const { audit } = await import('@/server/audit')
        await audit({ actorUserId: elevatedUser.id, actorLabel: elevatedUser.email, action: 'refund.process', entityType: 'RefundCase', entityId: id, after: result })
        return jsonOk(result)
      }
      throw errors.badRequest('Invalid refund operation.')
    }

    if (root === 'smtp' && id === 'verify') {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, `smtp-verify-${user.id}`, 3, 60 * 60_000)
      const { resolveSmtpConfig } = await import('@/server/communications-config')
      const config = await resolveSmtpConfig()
      if (!config.configured) throw errors.badRequest('Save complete SMTP settings before attempting a connection test.')
      const nodemailer = await import('nodemailer')
      const {mailTransportOptions} = await import('@/server/mail-transport-policy')
      const transport = nodemailer.createTransport(mailTransportOptions(config))
      let ok = false
      try { await transport.verify(); ok = true } catch { /* Never return raw SMTP errors: providers may echo tokens or usernames. */ }
      finally { transport.close() }
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'smtp.connection.test', entityType: 'PlatformSetting', entityId: 'smtp.provider.*', after: { ok } })
      return jsonOk({ ok, stage: ok ? (config.transport === 'loopback' ? 'connected' : 'authenticated') : 'failed', detail: ok
        ? (config.transport === 'loopback' ? 'Connected to the local mail relay. No email was sent, and inbox delivery remains unverified.' : 'Connected and authenticated to the SMTP server. No email was sent, and inbox delivery remains unverified.')
        : 'SMTP authentication or connection failed. Check the hostname, port, password, outbound access and provider restrictions.' }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (root === 'smtp' && id === 'test-message') {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, `smtp-test-message-${user.id}`, 2, 60 * 60_000)
      const { resolveSmtpConfig, validSmtpFrom } = await import('@/server/communications-config')
      if (!(await resolveSmtpConfig()).configured) throw errors.badRequest('Save complete SMTP settings before testing email delivery.')
      const recipient = typeof body.recipient === 'string' ? body.recipient.trim().toLowerCase() : ''
      if (!validSmtpFrom(recipient)) throw errors.badRequest('Enter a valid mailbox email address for this test.')
      if (body.confirmRecipient !== true) throw errors.badRequest('Confirm you control this mailbox and consent to this test email.')
      const { queueMessage } = await import('@/server/services/notify')
      const messageId = await queueMessage({ channel: 'EMAIL', target: recipient, template: 'ADMIN_PROVIDER_TEST',
        subject: 'iEventPlux SMTP connection test', body: 'This is a one-time iEventPlux email delivery test requested by a platform administrator. No action is required.',
        purpose: 'TRANSACTIONAL' })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'smtp.test_message.queue', entityType: 'MessageDelivery', entityId: messageId ?? 'not-queued', after: { channel: 'EMAIL' } })
      return jsonOk({ queued: Boolean(messageId), id: messageId, stage: 'queued', detail: 'Test email queued. Check the Message Log for SMTP server acceptance; recipient inbox delivery is not guaranteed.' })
    }

    if (root === 'sms-configuration' && id === 'test-message') {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, `sms-provider-test-${user.id}`, 2, 60 * 60_000)
      const { resolveHubtelCreds } = await import('@/server/hubtel/credentials')
      const creds = await resolveHubtelCreds()
      if (!creds.sms.clientId || !creds.sms.clientSecret || !creds.sms.senderId) throw errors.badRequest('Configure all Hubtel SMS credentials and an approved sender ID before testing.')
      const { normalizeAdminSmsTestPhone, providerTestAcknowledgment } = await import('@/server/communications-test-policy')
      const phone = normalizeAdminSmsTestPhone(body.phone)
      if (!phone) throw errors.badRequest('Enter the receiving phone in international format, such as +233XXXXXXXXX.')
      if (body.confirmCharge !== true || body.confirmRecipient !== true) throw errors.badRequest('Confirm that you control the phone and approve one potentially chargeable test SMS.')
      const { queueMessage } = await import('@/server/services/notify')
      const messageId = await queueMessage({ channel: 'SMS', target: phone, template: 'ADMIN_PROVIDER_TEST',
        body: 'iEventPlux SMS connection test, requested by your platform administrator. No action required.', purpose: 'TRANSACTIONAL' })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'sms.test_message.queue', entityType: 'MessageDelivery', entityId: messageId ?? 'not-queued', after: { channel: 'SMS' } })
      return jsonOk({ queued: Boolean(messageId), id: messageId, stage: 'queued', detail: providerTestAcknowledgment({ queued: Boolean(messageId), channel: 'SMS' }) })
    }

    if (root === 'smtp' && !id) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, 'smtp-config', 6, 60_000)
      if (process.env.IEVENTPLUX_MAIL_TRANSPORT === 'loopback') throw errors.forbidden('The local mail relay is managed by the server operator.')
      const { SMTP_SETTING_KEYS, encryptSmtpPassword, validSmtpHost, validSmtpFrom, validSmtpPort } = await import('@/server/communications-config')
      const { setSetting } = await import('@/server/settings')
      const fields = {
        host: typeof body.host === 'string' ? body.host.trim().toLowerCase() : '',
        port: body.port === undefined || body.port === '' ? '' : String(body.port).trim(),
        username: typeof body.username === 'string' ? body.username.trim() : '',
        password: typeof body.password === 'string' ? body.password : '',
        from: typeof body.from === 'string' ? body.from.trim() : '',
      }
      if (Object.values(fields).every((value) => value.length === 0)) throw errors.badRequest('Enter at least one SMTP setting.')
      if (fields.host && !validSmtpHost(fields.host)) throw errors.badRequest('Use a public SMTP hostname such as smtp.example.com; local hosts and IP addresses are not accepted.')
      if (fields.port && !validSmtpPort(Number(fields.port))) throw errors.badRequest('Supported SMTP ports are 465 (TLS), 587 (STARTTLS) or 2525 (STARTTLS).')
      if (fields.username && (fields.username.length > 200 || /[\r\n]/.test(fields.username))) throw errors.badRequest('SMTP username is invalid.')
      if (fields.password && (fields.password.length > 500 || fields.password.trim().length === 0)) throw errors.badRequest('SMTP password must be a non-empty app password (maximum 500 characters).')
      if (fields.from && !validSmtpFrom(fields.from)) throw errors.badRequest('Enter a valid sender email address, such as noreply@example.com.')
      const updates: { key: string; value: string }[] = []
      if (fields.host) updates.push({ key: SMTP_SETTING_KEYS.host, value: fields.host })
      if (fields.port) updates.push({ key: SMTP_SETTING_KEYS.port, value: fields.port })
      if (fields.username) updates.push({ key: SMTP_SETTING_KEYS.username, value: fields.username })
      if (fields.password) updates.push({ key: SMTP_SETTING_KEYS.password, value: encryptSmtpPassword(fields.password) })
      if (fields.from) updates.push({ key: SMTP_SETTING_KEYS.from, value: fields.from })
      for (const update of updates) await setSetting(update.key, update.value, user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'smtp.config.update', entityType: 'PlatformSetting', entityId: 'smtp.provider.*', after: { keys: updates.map((item) => item.key) } })
      const { resolveSmtpConfig, smtpAdminView } = await import('@/server/communications-config')
      return jsonOk({ smtp: smtpAdminView(await resolveSmtpConfig()), note: 'Credentials saved securely. Mail delivery remains unverified until a provider-accepted message is tested.' })
    }

    if (root === 'sms-configuration' && !id) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, 'sms-config', 6, 60_000)
      const { HUBTEL_SETTING_KEYS } = await import('@/server/hubtel/credentials')
      const { setSetting } = await import('@/server/settings')
      const clientId = typeof body.clientId === 'string' ? body.clientId.trim() : ''
      const clientSecret = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : ''
      const senderId = typeof body.senderId === 'string' ? body.senderId.trim() : ''
      if (!clientId && !clientSecret && !senderId) throw errors.badRequest('Enter an SMS client ID, secret or approved sender ID.')
      if ((clientId && clientId.length > 200) || (clientSecret && clientSecret.length > 300)) throw errors.badRequest('SMS credentials exceed allowed length.')
      if (senderId && !/^[A-Za-z0-9 -]{3,20}$/.test(senderId)) throw errors.badRequest('Sender ID must be 3–20 letters, numbers, spaces or hyphens, and approved by Hubtel.')
      const updates = [
        ...(clientId ? [{ key: HUBTEL_SETTING_KEYS.smsClientId, value: clientId }] : []),
        ...(clientSecret ? [{ key: HUBTEL_SETTING_KEYS.smsClientSecret, value: clientSecret }] : []),
        ...(senderId ? [{ key: HUBTEL_SETTING_KEYS.smsSenderId, value: senderId }] : []),
      ]
      for (const item of updates) await setSetting(item.key, item.value, user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'sms.config.update', entityType: 'PlatformSetting', entityId: 'hubtel.sms.*', after: { keys: updates.map((item) => item.key) } })
      return jsonOk({ saved: updates.length, note: 'Hubtel SMS credentials saved independently of checkout; delivery is not yet verified.' })
    }

    if (root === 'hubtel' && id === 'credentials') {
      // Round 14: platform admins can connect Hubtel without a redeploy.
      // Hubtel issues ONE API client per business account — the saved pair
      // feeds Checkout, Send Money and SMS. Secrets are write-only here.
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, 'hubtel-creds', 10, 60_000)
      const { HUBTEL_SETTING_KEYS } = await import('@/server/hubtel/credentials')
      const { setSetting } = await import('@/server/settings')
      const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
      const clientId = str(body.clientId, 200)
      const clientSecret = str(body.clientSecret, 300)
      const accountId = str(body.accountId, 100)
      const smsSenderId = str(body.smsSenderId, 40)
      const baseUrl = str(body.checkoutBase, 200)
      if (!clientId && !clientSecret && !accountId && !smsSenderId && !baseUrl) throw errors.badRequest('Nothing to save — provide at least one field.')
      const updates: { key: string; value: string }[] = []
      if (clientId) {
        updates.push({ key: HUBTEL_SETTING_KEYS.checkoutClientId, value: clientId })
        updates.push({ key: HUBTEL_SETTING_KEYS.sendMoneyClientId, value: clientId })
        updates.push({ key: HUBTEL_SETTING_KEYS.smsClientId, value: clientId })
      }
      if (clientSecret) {
        updates.push({ key: HUBTEL_SETTING_KEYS.checkoutClientSecret, value: clientSecret })
        updates.push({ key: HUBTEL_SETTING_KEYS.sendMoneyClientSecret, value: clientSecret })
        updates.push({ key: HUBTEL_SETTING_KEYS.smsClientSecret, value: clientSecret })
      }
      if (accountId) updates.push({ key: HUBTEL_SETTING_KEYS.sendMoneyAccountId, value: accountId })
      if (smsSenderId) updates.push({ key: HUBTEL_SETTING_KEYS.smsSenderId, value: smsSenderId })
      if (baseUrl && /^https:\/\//.test(baseUrl)) updates.push({ key: HUBTEL_SETTING_KEYS.checkoutBase, value: baseUrl.replace(/\/$/, '') })
      for (const u of updates) await setSetting(u.key, u.value, user.id)
      const { audit } = await import('@/server/audit')
      await audit({
        actorUserId: user.id,
        actorLabel: user.email,
        action: 'hubtel.credentials.update',
        entityType: 'PlatformSetting',
        entityId: 'hubtel.*',
        after: { keys: updates.map((u) => u.key) },
      })
      return jsonOk({ saved: updates.length, note: 'Credentials stored. The payments simulator switches off automatically if the checkout keys are complete.' })
    }

    if (root === 'hubtel' && id === 'probe') {
      // Round 14: empirical connection test — ONE real GHS 1.00 checkout initiate
      // (unpaid sessions expire at the provider; no live charge is possible).
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      await rateLimit(req, 'hubtel-probe', 6, 60_000)
      const { resolveHubtelCreds, HUBTEL_SETTING_KEYS, paymentsSimulatorActive } = await import('@/server/hubtel/credentials')
      const { probeCheckoutConnection } = await import('@/server/hubtel/payments')
      const { setSetting } = await import('@/server/settings')
      const creds = await resolveHubtelCreds()
      const probe = await probeCheckoutConnection(env.appUrl, creds)
      await setSetting(HUBTEL_SETTING_KEYS.probeResult, JSON.stringify(probe), user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'hubtel.probe', entityType: 'PlatformSetting', entityId: HUBTEL_SETTING_KEYS.probeResult, after: { verdict: probe.verdict, httpStatus: probe.httpStatus } })
      return jsonOk({ probe, paymentsMode: paymentsSimulatorActive(creds) ? 'SIMULATOR' : 'REAL' })
    }

    if (root === 'settings' && !id) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required.')
      const key = sanitizeText(body.key, 60)
      const value = sanitizeText(body.value, 200)
      const { DEFAULT_SETTINGS } = await import('@/server/settings')
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) throw errors.forbidden('This setting is managed by its dedicated, credential-safe administration form.')
      const { setSetting } = await import('@/server/settings')
      await setSetting(key, value, user.id)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'settings.set', entityType: 'PlatformSetting', entityId: key, after: { value } })
      return jsonOk({ key, value })
    }

    if (root === 'sweeps' && id) {
      if (!platformCan(user.role, 'admin:console')) throw errors.forbidden('Staff role required.')
      const kind = ['reconcile', 'reservations', 'reminders', 'lifecycle', 'sms', 'payouts'].includes(id)
        ? (id as 'reconcile' | 'reservations' | 'reminders' | 'lifecycle' | 'sms' | 'payouts')
        : null
      if (!kind) throw errors.badRequest('Unknown sweep.')
      const result = await sweepOnce(kind)
      return jsonOk({ sweep: kind, result })
    }

    // ── Round 31: taxonomy (categories) management — the last zero-writer ──
    // models get real write paths. Slugs are IMMUTABLE once created (events
    // reference the slug string; a rename would orphan them) and a category
    // in use cannot be deleted — deactivate it instead.
    if (root === 'categories' && !id) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required for taxonomy changes.')
      await rateLimit(req, 'taxonomy', 20, 60_000)
      const name = sanitizeText(body.name, 60)
      if (name.length < 3) throw errors.badRequest('Category name is required (at least 3 characters).')
      // Slug: explicit if provided, otherwise derived from the name.
      const rawSlug = typeof body.slug === 'string' && body.slug.trim() ? body.slug : name
      const slug = rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 40)
      if (slug.length < 2) throw errors.badRequest('Could not derive a slug from that name — use letters and digits.')
      const existing = await db.category.findUnique({ where: { slug } })
      if (existing) throw errors.conflict(`A category with slug "${slug}" already exists.`)
      const color = sanitizeText(body.color, 7)
      const category = await db.category.create({
        data: {
          name,
          slug,
          icon: sanitizeText(body.icon, 40) || 'calendar',
          color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#10b981',
          sortOrder: Math.max(0, Math.min(999, Math.round(Number(body.sortOrder ?? 0)))),
          active: body.active === undefined ? true : Boolean(body.active),
        },
      })
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'category.create', entityType: 'Category', entityId: category.id, after: { slug, name } })
      return jsonOk({ category, note: 'Live immediately — discovery filters, homepage chips and the event editor read the catalog in real time.' })
    }

    if (root === 'categories' && id && (op === 'update' || op === 'delete')) {
      if (!platformCan(user.role, 'admin:settings')) throw errors.forbidden('Super administrator role required for taxonomy changes.')
      await rateLimit(req, 'taxonomy', 20, 60_000)
      const category = await db.category.findUnique({ where: { id } })
      if (!category) throw errors.notFound('Category not found.')
      const { audit } = await import('@/server/audit')

      if (op === 'delete') {
        const inUse = await db.event.count({ where: { categorySlug: category.slug, deletedAt: null } })
        if (inUse > 0) throw errors.conflict(`This category is used by ${inUse} event${inUse === 1 ? '' : 's'} — deactivate it instead (inactive categories vanish from filters and the event editor, while existing events keep their label).`)
        await db.category.delete({ where: { id } })
        await audit({ actorUserId: user.id, actorLabel: user.email, action: 'category.delete', entityType: 'Category', entityId: id, before: { slug: category.slug, name: category.name } })
        return jsonOk({ deleted: true })
      }

      const data: Record<string, unknown> = {}
      if (body.slug !== undefined && String(body.slug) !== category.slug) {
        throw errors.badRequest('The slug is immutable — events reference it directly. Create a new category and deactivate this one instead.')
      }
      if (body.name !== undefined) {
        const name = sanitizeText(body.name, 60)
        if (name.length < 3) throw errors.badRequest('Category name is required (at least 3 characters).')
        data.name = name
      }
      if (body.icon !== undefined) data.icon = sanitizeText(body.icon, 40) || 'calendar'
      if (body.color !== undefined) {
        const color = sanitizeText(body.color, 7)
        if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw errors.badRequest('Color must be a #RRGGBB hex value.')
        data.color = color
      }
      if (body.sortOrder !== undefined) data.sortOrder = Math.max(0, Math.min(999, Math.round(Number(body.sortOrder) || 0)))
      if (body.active !== undefined) data.active = Boolean(body.active)
      if (Object.keys(data).length === 0) throw errors.badRequest('Nothing to update.')
      const updated = await db.category.update({ where: { id }, data })
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'category.update', entityType: 'Category', entityId: id, before: { active: category.active, name: category.name }, after: { fields: Object.keys(data) } })
      return jsonOk({ category: updated })
    }

    if (root === 'users' && id && op === 'suspend') {
      if (!platformCan(user.role, 'admin:users')) throw errors.forbidden('Support role required.')
      if(body.expectedUserId!==user.id)throw errors.conflict('Your account changed. Refresh the user management workspace.')
      if (typeof body.suspend!=='boolean') throw errors.badRequest('Choose suspend or reactivate.')
      const suspend = body.suspend
      const {canChangeManagedAccount}=await import('@/server/identity-contact')
      await db.$transaction(async tx=>{
        const target=await tx.user.findUnique({where:{id},select:{id:true,role:true,status:true,deletedAt:true}})
        if(!target||!canChangeManagedAccount(user.id,target,suspend))throw errors.conflict('This member is not eligible for that transition.')
        const changed=await tx.user.updateMany({where:{id,role:'USER',deletedAt:null,status:target.status},data:{status:suspend?'SUSPENDED':'ACTIVE'}})
        if(changed.count!==1)throw errors.conflict('The account changed. Reload and try again.')
        if(suspend)await tx.session.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date()}})
        await tx.auditLog.create({data:{actorUserId:user.id,actorLabel:user.email??'admin:'+user.id,action:suspend?'user.suspend':'user.restore',entityType:'User',entityId:id}})
      })
      return jsonOk({ suspended: suspend })
    }

    if (root === 'ops' && id === 'check') {
      // Runs the SAME probe cycle as the standing monitor (src/server/ops/monitor.ts)
      // and persists it — the button is an on-demand datapoint, not a different truth.
      await rateLimit(req, 'ops-check', 6, 60_000)
      const { runOpsChecks, recordOpsChecks } = await import('@/server/ops/monitor')
      const probes = await runOpsChecks(env.appUrl)
      const recorded = await recordOpsChecks(probes)
      const { audit } = await import('@/server/audit')
      await audit({ actorUserId: user.id, actorLabel: user.email, action: 'ops.check', entityType: 'OpsCheck', entityId: 'cycle' })
      return jsonOk({ probes, ...recorded })
    }

    throw errors.notFound('Unknown admin operation.')
  })
}
