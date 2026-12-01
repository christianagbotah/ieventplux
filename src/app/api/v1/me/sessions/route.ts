import {NextRequest} from 'next/server'
import {handle,jsonOk,errors,requireSession} from '@/server/api'
import {accountSessionSnapshot} from '@/server/account-session-overview'

export async function GET(req:NextRequest){
 return handle(async()=>{
  const {user,sessionId}=await requireSession()
  if(req.nextUrl.searchParams.get('expectedUserId')!==user.id)throw errors.conflict('Your account changed. Refresh sign-in sessions.')
  const snapshot=await accountSessionSnapshot(user.id,sessionId)
  if(!snapshot)throw errors.unauthorized()
  const {items,total,hasMore}=snapshot
  return jsonOk({items,total,hasMore},{headers:{'Cache-Control':'private, no-store'}})
 })
}
