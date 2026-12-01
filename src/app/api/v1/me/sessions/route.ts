import {NextRequest} from 'next/server'
import {handle,jsonOk,errors,requireSession} from '@/server/api'
import {db} from '@/lib/db'
import {sessionSummary} from '../../../../../../mobile/src/lib/account-session'

export async function GET(req:NextRequest){
 return handle(async()=>{
  const {user,sessionId}=await requireSession()
  if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Your account changed. Refresh sign-in sessions.')
  const where={userId:user.id,revokedAt:null,expiresAt:{gt:new Date()}}
  const select={id:true,userAgent:true,createdAt:true,lastSeenAt:true,expiresAt:true} as const
  const [current,others,total]=await db.$transaction([
   db.session.findFirst({where:{...where,id:sessionId},select}),
   db.session.findMany({where:{...where,id:{not:sessionId}},select,orderBy:[{lastSeenAt:'desc'},{id:'desc'}],take:49}),
   db.session.count({where})
  ])
  if(!current)throw errors.unauthorized()
  const items=[current,...others].map(row=>sessionSummary(row,sessionId))
  return jsonOk({items,total,hasMore:total>items.length},{headers:{'Cache-Control':'private, no-store'}})
 })
}
