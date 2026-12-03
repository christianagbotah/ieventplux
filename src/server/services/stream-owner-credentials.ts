import {db} from '../../lib/db'
import {readDisabledIngestCredentials} from '../cloudflare-stream-input'
import {mayRevealDisabledIngest,unchangedOwnerClaim} from '../stream-owner-policy'
type Config={accountId:string;apiToken:string;certificationEnabled:boolean}
async function load(broadcastId:string){
 return db.streamProviderClaim.findUnique({where:{broadcastId},include:{broadcast:{include:{event:{include:{org:{select:{ownerId:true,status:true,deletedAt:true}}}}}}}})
}
/** Internal-only service: no client route is enabled. Do not log or persist
 * the returned secret; future route must use private/no-store and recent auth. */
export async function revealOwnedDisabledIngest(broadcastId:string,userId:string,c:Config){
 if(process.env.IEVENTPLUX_STREAM_CERTIFICATION_ENABLED!=='yes'||process.env.IEVENTPLUX_STREAM_INGEST_REVEAL_ENABLED!=='yes'||!c.certificationEnabled)throw Error('Stream credential certification is disabled.')
 const row=await load(broadcastId)
 if(!row||!row.inputId||!mayRevealDisabledIngest(row,userId,c.accountId))throw Error('Current broadcast owner and disabled input required.')
 const credentials=await readDisabledIngestCredentials(c,{...row,inputId:row.inputId})
 if(!credentials||!unchangedOwnerClaim(row,await load(broadcastId),userId,c.accountId))throw Error('Stream credential evidence not confirmed.')
 return credentials
}
