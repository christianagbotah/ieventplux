import {smsBaseUrl,validSmsInput,safeSmsMessageId,acceptedSmsId,boundSmsDeliveryState,smsTransportConfigValid,type SmsTransportConfig} from './sms-policy'
type Result={ok:boolean;provider:'HUBTEL';messageId?:string;error?:string}
type Delivery={ok:boolean;state:'ACCEPTED'|'DELIVERED'|'FAILED'|'UNKNOWN';detail?:string}
function headers(c:SmsTransportConfig){return {Accept:'application/json',Authorization:'Basic '+Buffer.from(c.clientId+':'+c.clientSecret).toString('base64')}}
export async function sendHubtelSms(c:SmsTransportConfig,to:string,body:string,fetcher:typeof fetch=fetch):Promise<Result>{
 const provider='HUBTEL' as const
 if(!smsTransportConfigValid(c)||!validSmsInput(to,body))return {ok:false,provider,error:'SMS_UNAVAILABLE: Invalid provider configuration or message.'}
 try{
  const base=smsBaseUrl(c.base)
  // The Business single-message endpoint accepts a scalar international recipient.
  // Preserve the existing configured non-Business contract and never retry a send
  // with another body or host: the first request may already have been accepted.
  const payload=base==='https://sms.hubtel.com'
   ? {From:c.senderId,To:to.replace(/^\+/,''),Content:body}
   : {From:c.senderId,To:[to],Content:body,RegisteredDelivery:true}
  const res=await fetcher(base+'/v1/messages/send',{method:'POST',headers:{...headers(c),'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(!res.ok)return {ok:false,provider,error:'SMS send failed (HTTP '+res.status+').'}
  const id=acceptedSmsId(await res.json())
  if(!id)return {ok:false,provider,error:'Provider did not confirm SMS acceptance with a valid message ID.'}
  return {ok:true,provider,messageId:id}
 }catch{return {ok:false,provider,error:'SMS provider request was not confirmed.'}}
}
export async function observeHubtelSms(c:SmsTransportConfig,id:string,fetcher:typeof fetch=fetch):Promise<Delivery>{
 if(!smsTransportConfigValid(c)||!safeSmsMessageId(id))return {ok:false,state:'UNKNOWN',detail:'Invalid provider configuration or message ID.'}
 try{
  const res=await fetcher(smsBaseUrl(c.base)+'/v1/messages/'+encodeURIComponent(id),{method:'GET',headers:headers(c),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(!res.ok)return {ok:false,state:'UNKNOWN',detail:'HTTP '+res.status}
  const state=boundSmsDeliveryState(await res.json(),id)
  return {ok:state!=='UNKNOWN',state,detail:state}
 }catch{return {ok:false,state:'UNKNOWN',detail:'SMS delivery status not confirmed.'}}
}
