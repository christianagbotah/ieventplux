import {Prisma} from '@prisma/client'
import {ticketFilterBounds,type TicketFilter} from '../../mobile/src/lib/ticket-lifecycle'
type Tx=Prisma.TransactionClient
type HistoryRow={id:string;eventId:string;eventTitle:string;eventStartsAt:Date;eventEndsAt:Date;eventTimezone:string;organizationName:string;ticketTypeName:string;ticketTypeKind:string;transferredAt:Date}
type WalletKey={id:string;history:boolean}
export function historyProjection(row:HistoryRow){
 return {id:row.id,eventId:row.eventId,code:'',holderName:'',status:'TRANSFERRED' as const,checkedInAt:null,historyOnly:true as const,transferredAt:row.transferredAt,
  event:{id:row.eventId,title:row.eventTitle,slug:'',coverImageUrl:null,startsAt:row.eventStartsAt,endsAt:row.eventEndsAt,timezone:row.eventTimezone,venue:null,org:{name:row.organizationName}},
  ticketType:{name:row.ticketTypeName,kind:row.ticketTypeKind,includesVirtualAccess:false}}
}
/** Only authenticated former holder history and ordinary wallet IDs. No current holder or credential. */
export async function transferWalletPage(tx:Tx,userId:string,filter:TicketFilter,offset:number,take:number){
 const b=ticketFilterBounds(filter)
 const current=Prisma.sql`SELECT t.id,e."startsAt" AS start_at,false AS history FROM "Ticket" t JOIN "Event" e ON e.id=t."eventId" WHERE t."userId"=${userId}
  ${filter.status==='TRANSFERRED'?Prisma.sql`AND t.status='TRANSFERRED'`:Prisma.empty}
  ${filter.query?Prisma.sql`AND e.title ILIKE ${'%'+filter.query+'%'}`:Prisma.empty}
  ${b.gte?Prisma.sql`AND e."startsAt">=${b.gte}`:Prisma.empty}
  ${b.lt?Prisma.sql`AND e."startsAt"<${b.lt}`:Prisma.empty}`
 const historic=Prisma.sql`SELECT h.id,h."eventStartsAt" AS start_at,true AS history FROM "TicketTransferHistory" h WHERE h."formerHolderId"=${userId}
  ${filter.query?Prisma.sql`AND h."eventTitle" ILIKE ${'%'+filter.query+'%'}`:Prisma.empty}
  ${b.gte?Prisma.sql`AND h."eventStartsAt">=${b.gte}`:Prisma.empty}
  ${b.lt?Prisma.sql`AND h."eventStartsAt"<${b.lt}`:Prisma.empty}`
 const union=Prisma.sql`${current} UNION ALL ${historic}`
 const keys=await tx.$queryRaw<WalletKey[]>`SELECT id,history FROM (${union}) u ORDER BY start_at ASC,id ASC OFFSET ${offset} LIMIT ${take}`
 const counts=await tx.$queryRaw<{total:bigint}[]>`SELECT count(*) AS total FROM (${union}) u`
 const ids=keys.filter(k=>k.history).map(k=>k.id)
 const rows=ids.length?await tx.$queryRaw<HistoryRow[]>`SELECT id,"eventId","eventTitle","eventStartsAt","eventEndsAt","eventTimezone","organizationName","ticketTypeName","ticketTypeKind","transferredAt" FROM "TicketTransferHistory" WHERE "formerHolderId"=${userId} AND id IN (${Prisma.join(ids)})`:[]
 return {keys,total:Number(counts[0].total),history:new Map(rows.map(row=>[row.id,historyProjection(row)]))}
}
