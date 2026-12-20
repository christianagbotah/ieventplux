import { NextRequest } from 'next/server'
import { handle, jsonOk, requireUser, errors, pagination } from '@/server/api'
import { db } from '@/lib/db'
import type {Prisma} from '@prisma/client'
import {effectiveTicketStatus,parseTicketFilter,ticketFilterBounds} from '../../../../../mobile/src/lib/ticket-lifecycle'

/** GET /api/v1/tickets — my tickets (supports offline caching via cache-busted fetch). */
export async function GET(req: NextRequest) {
  return handle(async () => {
    const user = await requireUser()
    const { page, pageSize, offset } = pagination(req, 20, 50)
    let filter:ReturnType<typeof parseTicketFilter>
    try{filter=parseTicketFilter(req.nextUrl.searchParams)}catch(e){throw errors.badRequest(e instanceof Error?e.message:'Invalid ticket filters.')}
    const now=new Date(),bounds=ticketFilterBounds(filter)
    const where:Prisma.TicketWhereInput={userId:user.id,AND:[]}
    const conditions:Prisma.TicketWhereInput[]=[]
    if(filter.query||bounds.gte||bounds.lt)conditions.push({event:{...(filter.query?{title:{contains:filter.query,mode:'insensitive'}}:{}),...(bounds.gte||bounds.lt?{startsAt:bounds}:{})}})
    const active:Prisma.EventWhereInput={deletedAt:null,status:{notIn:['CANCELLED','POSTPONED','ENDED']},endsAt:{gt:now}}
    if(filter.status==='VALID')conditions.push({status:'VALID',event:active})
    else if(filter.status==='CANCELLED')conditions.push({OR:[{status:'CANCELLED'},{status:'VALID',event:{OR:[{deletedAt:{not:null}},{status:'CANCELLED'}]}}]})
    else if(filter.status==='POSTPONED')conditions.push({OR:[{status:'POSTPONED'},{status:'VALID',event:{status:'POSTPONED',deletedAt:null}}]})
    else if(filter.status==='EXPIRED')conditions.push({OR:[{status:'EXPIRED'},{status:'VALID',event:{deletedAt:null,status:{notIn:['CANCELLED','POSTPONED']},OR:[{status:'ENDED'},{endsAt:{lte:now}}]}}]})
    else if(filter.status)conditions.push({status:filter.status})
    where.AND=conditions
    const items = await db.ticket.findMany({
      where,
      select: {
        id:true, eventId:true, code:true, holderName:true, status:true, checkedInAt:true,
        event: { select: { id: true, title: true, slug: true, coverImageUrl:true, startsAt: true, endsAt: true, status:true, deletedAt:true, timezone: true, venue: { select: { name: true, city: true } }, org: { select: { name: true } } } },
        ticketType: { select: { name: true, kind: true, includesVirtualAccess:true } },
      },
      orderBy: [{ event: { startsAt: 'asc' } }, { id: 'asc' }],
      skip: offset,
      take: pageSize,
    })
    const total = await db.ticket.count({where})
    return jsonOk({items:items.map(ticket=>({...ticket,status:effectiveTicketStatus(ticket,now.getTime())})),total,page,pageSize,hasMore:page*pageSize<total},{headers:{'Cache-Control':'private, no-store'}})
  })
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    void req
    throw errors.notFound('Use /api/v1/tickets/[id] for a single ticket.')
  })
}
