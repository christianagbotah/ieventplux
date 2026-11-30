import {db} from '@/lib/db'
import {handle,jsonOk,requirePlatformRole} from '@/server/api'
export async function GET(){
 return handle(async()=>{
  await requirePlatformRole('admin:settings')
  const items=await db.publicJobListing.findMany({where:{status:{in:['PENDING','PUBLISHED']}},orderBy:{createdAt:'desc'},take:100,include:{org:{select:{name:true,slug:true,status:true,verifiedAt:true}}}})
  const counts=await db.moderationReport.groupBy({by:['targetId'],where:{targetType:'JOB_LISTING',targetId:{in:items.map(j=>j.id)},status:{in:['OPEN','REVIEWING']}},_count:{_all:true}})
  const pending=new Map(counts.map(r=>[r.targetId,r._count._all]))
  return jsonOk({items:items.map(j=>({...j,openReports:pending.get(j.id)??0}))},{headers:{'Cache-Control':'private, no-store'}})
 })
}
