import {db} from '@/lib/db'
import {handle,jsonOk,requirePlatformRole} from '@/server/api'
export async function GET(){
 return handle(async()=>{
  await requirePlatformRole('admin:settings')
  const items=await db.publicJobListing.findMany({where:{status:{in:['PENDING','PUBLISHED']}},orderBy:{createdAt:'desc'},take:100,include:{org:{select:{name:true,slug:true,status:true,verifiedAt:true}}}})
  return jsonOk({items},{headers:{'Cache-Control':'private, no-store'}})
 })
}
