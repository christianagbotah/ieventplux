import {db} from '../../lib/db'
import type {Prisma} from '@prisma/client'
import {configuredStopWorker} from '../stream-stop-policy'
export const STOP_WORKER_FRESH_MS=60_000
export function freshStopWorkerReceipt(row:{observedAt:Date;healthy:boolean}|null,now=new Date()){
 if(!row||row.healthy!==true)return false
 const age=now.getTime()-row.observedAt.getTime()
 return Number.isFinite(age)&&age>=0&&age<=STOP_WORKER_FRESH_MS
}
/** Only the independently scheduled worker loop records completed ticks.
 * A partially failed stop batch never counts as healthy. No provider secrets
 * or raw provider data are persisted. */
export async function recordStopWorkerReceipt(accountId:string,healthy:boolean){
 const worker=configuredStopWorker(process.env)
 if(!worker||worker.accountId!==accountId)throw Error('Stop worker account mismatch.')
 const observedAt=new Date()
 await db.streamStopWorkerReceipt.upsert({where:{accountId},create:{accountId,observedAt,healthy},update:{observedAt,healthy}})
}
export async function requireFreshStopWorker(accountId:string,client:Prisma.TransactionClient=db){
 const receipt=await client.streamStopWorkerReceipt.findUnique({where:{accountId}})
 if(!freshStopWorkerReceipt(receipt))throw Error('Independent stop-worker receipt missing, unhealthy or stale.')
}
/** A private certification start must not compete with any other unresolved
 * active or uncertain provider input on the same account. */
export async function requireExclusivePrivateStart(accountId:string,broadcastId:string,client:Prisma.TransactionClient=db){
 const count=await client.streamProviderClaim.count({where:{accountId,broadcastId:{not:broadcastId},OR:[{state:{notIn:['DISABLED','STOPPED']}},{state:'DISABLED',stopRequestedAt:{not:null}}]}})
 if(count!==0)throw Error('Another unresolved provider input requires review.')
}
