import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, readJson, errors, rateLimit } from '@/server/api'
import { db } from '@/lib/db'
import {ticketCode,correlationId} from '@/server/ids'
import {effectiveTicketStatus} from '../../../../../../../mobile/src/lib/ticket-lifecycle'

type RouteContext = { params: Promise<{ token: string }> }

/** POST /api/v1/tickets/transfer/[token] — claim a transferred ticket. */
export async function POST(req: NextRequest, ctx: RouteContext) {
  return handle(async () => {
    await rateLimit(req, 'transfer', 10, 60_000)
    const { token } = await ctx.params
    const user = await requireUser()
    const body=await readJson<{expectedUserId?:string}>(req)
    if(body.expectedUserId!==undefined&&body.expectedUserId!==user.id)throw errors.forbidden('Your account changed. Sign in again before claiming a ticket.')
    if(!/^[a-f0-9]{32}$/.test(token))throw errors.notFound('This transfer link is invalid.')
    const ticket = await db.ticket.findFirst({ where: { transferToken: token },include:{event:{select:{status:true,endsAt:true,deletedAt:true,title:true,startsAt:true,timezone:true,org:{select:{name:true}}}},ticketType:{select:{name:true,kind:true}}} })
    if (!ticket) throw errors.notFound('This transfer link is invalid.')
    if (effectiveTicketStatus(ticket) !== 'VALID') throw errors.conflict('This ticket can no longer be claimed.')
    if (!ticket.userId) throw errors.conflict('This transfer no longer has a holder.')
    if (ticket.userId === user.id) throw errors.badRequest('This ticket already belongs to you.')

    // The conditional update is the claim, not a preliminary read. Admission
    // and competing claims share the same ticket state/credential boundary.
    const formerHolderId=ticket.userId
    await db.$transaction(async tx=>{
    const changed=await tx.ticket.updateMany({
      where:{id:ticket.id,userId:ticket.userId,transferToken:token,status:'VALID',code:ticket.code,event:{endsAt:{gt:new Date()},status:{notIn:['ENDED','CANCELLED','POSTPONED']},deletedAt:null}},
      data:{userId:user.id,holderName:user.displayName,holderEmail:user.email,
        transferToken:null,transferredFrom:ticket.userId,code:ticketCode()},
    })
    if(changed.count!==1)throw errors.conflict('This ticket was claimed or its status changed. Refresh and try again.')
    // An immutable, credential-free snapshot must commit with the ownership change.
    await tx.$executeRaw`INSERT INTO "TicketTransferHistory" ("id","formerHolderId","sourceTicketId","eventId","eventTitle","eventStartsAt","eventEndsAt","eventTimezone","organizationName","ticketTypeName","ticketTypeKind")
      VALUES (${'history-'+correlationId()},${formerHolderId},${ticket.id},${ticket.eventId},${ticket.event.title},${ticket.event.startsAt},${ticket.event.endsAt},${ticket.event.timezone},${ticket.event.org.name},${ticket.ticketType.name},${ticket.ticketType.kind})`
    })
    const { notifyUser } = await import('@/server/services/notify')
    if (ticket.userId) {
      await notifyUser({ userId: ticket.userId, type: 'TICKET_TRANSFERRED', title: 'Ticket transferred', body: 'Your ticket was claimed by its new holder.', link: '#/me?tab=tickets' }).catch(() => {})
    }
    return jsonOk({ claimed: true, ticketId: ticket.id },{headers:{'Cache-Control':'private, no-store'}})
  })
}
