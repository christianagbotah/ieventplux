import {configuredStopWorker} from './stream-stop-policy'
import {configuredStreamBudget} from './stream-reservation-policy'
export function privateEncoderScope(env:Record<string,string|undefined>,broadcastId:string,userId:string){
 if(env.IEVENTPLUX_STREAM_ENCODER_PREPARATION_ENABLED!=='yes'||env.IEVENTPLUX_STREAM_STUDIO_CERTIFICATION_ENABLED!=='yes'||env.IEVENTPLUX_STREAM_START_CERTIFICATION_ENABLED!=='yes'||env.IEVENTPLUX_STREAM_CERTIFICATION_BROADCAST_ID!==broadcastId||env.IEVENTPLUX_STREAM_CERTIFICATION_OWNER_ID!==userId)return null
 const config=configuredStopWorker(env)
 if(!config)return null
 try{configuredStreamBudget(config.accountId,{accountId:env.CF_STREAM_ACCOUNT_ID,minutes:env.IEVENTPLUX_STREAM_MAX_RESERVED_MINUTES,viewerMinutes:env.IEVENTPLUX_STREAM_MAX_RESERVED_VIEWER_MINUTES})}catch{return null}
 return config
}
export function privateEncoderAction(raw:unknown,owner:string){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid private encoder action.')
 const x=raw as Record<string,unknown>
 if(Object.keys(x).some(k=>!['action','expectedUserId','acknowledgePrivateTest'].includes(k))||x.expectedUserId!==owner||x.acknowledgePrivateTest!==true||(x.action!=='PROVISION'&&x.action!=='REVEAL'))throw Error('Explicit private encoder acknowledgement required.')
 return x.action
}
