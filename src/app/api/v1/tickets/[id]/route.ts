import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors } from '@/server/api'
import { db } from '@/lib/db'
import { ticketQrPayload, qrSvg } from '@/server/qr'
import { transferToken } from '@/server/ids'
import {effectiveTicketStatus} from '../../../../../../mobile/src/lib/ticket-lifecycle'

type RouteContext = { params: Promise<{ id: string }> }

/** GET /api/v1/tickets/[id] — ticket detail + server-generated QR SVG (no personal data inside the QR). */
export async function GET(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { id } = await ctx.params
    if(id.startsWith('history-'))throw errors.notFound('Ticket not found in your wallet.')
    const user = await requireUser()
    // Entry passes are personal. Organizer staff use event attendee and
    // check-in roster endpoints, not another attendee's wallet credential.
    const ticket = await db.ticket.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true, eventId: true, code: true, holderName: true,
        status: true, checkedInAt: true, seatInfo: true,
        event: { select: { id: true, title: true, slug: true, coverImageUrl: true, startsAt: true, endsAt: true, status:true, deletedAt:true, timezone: true, venue: { select: {name:true,city:true} }, org: { select: { name: true } } } },
        ticketType: { select: { name: true, kind: true, includesVirtualAccess: true } },
      },
    })
    if (!ticket) throw errors.notFound('Ticket not found in your wallet.')
    const status=effectiveTicketStatus(ticket)
    // Keep legacy wallet clients compatible; new wallets explicitly request no invalid QR.
    const payload = status==='VALID'||req.nextUrl.searchParams.get('lifecycle')!=='1'?ticketQrPayload(ticket.id, ticket.code):''
    return jsonOk({
      ticket: {
        ...ticket, status,
        qrPayload: payload,
        qrSvg: payload?await qrSvg(payload, 240, true):'',
        qrArtworkReady: Boolean(payload),
      },
    }, {headers:{'Cache-Control':'private, no-store'}})
  })
}

/** POST /api/v1/tickets/[id] — initiate transfer (creates a one-time claim token). */
export async function POST(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    const { id } = await ctx.params
    if(id.startsWith('history-'))throw errors.notFound('Ticket not found in your wallet.')
    const user = await requireUser()
    const body = await readJson<{ action?: string; expectedUserId?:string }>(req)
    if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.forbidden('Your account changed. Sign in again before transferring a ticket.')
    const ticket = await db.ticket.findUnique({ where: { id },include:{event:{select:{status:true,endsAt:true,deletedAt:true}}} })
    if (!ticket) throw errors.notFound('Ticket not found.')
    if (ticket.userId !== user.id) throw errors.forbidden('Only the ticket holder can transfer it.')
    if (effectiveTicketStatus(ticket) !== 'VALID') throw errors.conflict('This ticket cannot be transferred.')

    if (body.action === 'transfer') {
      const token = transferToken()
      const changed=await db.ticket.updateMany({where:{id,userId:user.id,status:'VALID',code:ticket.code,event:{endsAt:{gt:new Date()},status:{notIn:['ENDED','CANCELLED','POSTPONED']},deletedAt:null}},data:{transferToken:token}})
      if(changed.count!==1)throw errors.conflict('Ticket changed. Refresh your wallet and try again.')
      return jsonOk({ transferToken: token, claimUrl: `${(await import('@/server/env')).env.appUrl}/#/claim/${token}`, note: 'Share this link with the recipient. It can be claimed once.' },{headers:{'Cache-Control':'private, no-store'}})
    }
    throw errors.badRequest('Unknown ticket action.')
  })
}
