import {Prisma} from '@prisma/client'
import {db} from '@/lib/db'
import {sessionSummary} from '../../mobile/src/lib/account-session'
export async function accountSessionSnapshot(userId:string,sessionId:string){
 const now=new Date()
 const where={userId,revokedAt:null,expiresAt:{gt:now}}
 const select={id:true,userAgent:true,createdAt:true,lastSeenAt:true,expiresAt:true,elevatedAt:true} as const
 const [current,others,total]=await db.$transaction([
  db.session.findFirst({where:{...where,id:sessionId},select}),
  db.session.findMany({where:{...where,id:{not:sessionId}},select,orderBy:[{lastSeenAt:'desc'},{id:'desc'}],take:49}),
  db.session.count({where})
 ],{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
 if(!current)return null
 const rows=[current,...others]
 return {rows,items:rows.map(row=>sessionSummary(row,sessionId)),total,hasMore:total>rows.length}
}
