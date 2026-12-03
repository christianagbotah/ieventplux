import {db} from '../../lib/db'
import {processRequestedStreamStop} from './stream-stop'
import {configuredStopWorker,streamStopRetryDue,STREAM_STOP_BATCH,STREAM_STOP_RETRY_MS} from '../stream-stop-policy'

/** Bounded retry. A durable compare-and-set on updatedAt claims the cooldown
 * before external observation/disable. At most two claims per tick and no
 * retry of unknown identities. Crash/timeout leaves the intent reserved.
 * Do not log provider responses or claim identifiers. */
export async function runStreamStopTick(fetcher:typeof fetch=fetch){
 const config=configuredStopWorker(process.env)
 if(!config)return {attempted:0,stopped:0}
 const now=new Date()
 const rows=await db.streamProviderClaim.findMany({
  where:{accountId:config.accountId,state:{in:['DISABLED','STOP_BOUND']},inputId:{not:null},stopRequestedAt:{not:null},updatedAt:{lte:new Date(now.getTime()-STREAM_STOP_RETRY_MS)}},
  orderBy:[{updatedAt:'asc'},{broadcastId:'asc'}],take:STREAM_STOP_BATCH
 })
 let attempted=0,stopped=0
 for(const row of rows){
  if(!streamStopRetryDue(row,config.accountId,now))continue
  const lease=await db.streamProviderClaim.updateMany({
   where:{broadcastId:row.broadcastId,accountId:row.accountId,operationId:row.operationId,state:row.state,inputId:row.inputId,stopRequestedAt:row.stopRequestedAt,updatedAt:row.updatedAt},
   data:{updatedAt:now}
  })
  if(lease.count!==1)continue
  attempted++
  try{
   const result=await processRequestedStreamStop(row.broadcastId,config,fetcher)
   if(result.state==='STOPPED')stopped++
  }catch{
   // Leave pending intent and cumulative reservation unchanged. The next
   // eligible tick re-observes the exact provider input, never reprovisions.
   console.warn('[worker] stream stop remains pending')
  }
 }
 return {attempted,stopped}
}
