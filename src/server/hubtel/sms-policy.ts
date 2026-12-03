/** Ported safety principles from Variety Groceries; no provider requests here.
 * Retains iEventPlux's configured v1 contract pending live SMS UAT. */
export function smsBaseUrl(base:string){
 if(typeof base!=='string'||/[\\\x00-\x20\x7f]/.test(base))throw new Error('Invalid SMS provider URL.')
 const u=new URL(base)
 if(u.protocol!=='https:'||!u.hostname.endsWith('.hubtel.com')||u.hostname==='.hubtel.com'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')throw new Error('Invalid SMS provider URL.')
 return u.origin
}
export function validSmsInput(to:string,body:string){
 return /^\+?[0-9]{9,15}$/.test(to)&&typeof body==='string'&&body.trim().length>0&&body.length<=1600&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body)
}
export function safeSmsMessageId(value:unknown):value is string{
 return typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)
}
export function acceptedSmsId(raw:unknown):string|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const d=raw as Record<string,unknown>
 const codes=[d.status,d.Status,d.ResponseCode,d.responseCode].filter(x=>x!==undefined)
 const accepted=(x:unknown)=>x===0||x==='0'||x==='0000'||x==='success'||x==='Success'
 if(d.submitted===false||!(codes.length?codes.every(accepted):d.submitted===true))return null
 const nested=d.data&&typeof d.data==='object'&&!Array.isArray(d.data)?(d.data as Record<string,unknown>).messageId:undefined
 const ids=[d.MessageId,d.messageId,nested].filter(x=>x!==undefined)
 return ids.length&&ids.every(x=>safeSmsMessageId(x)&&x===ids[0])?ids[0] as string:null
}
export function smsDeliveryState(raw:unknown):'ACCEPTED'|'DELIVERED'|'FAILED'|'UNKNOWN'{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return 'UNKNOWN'
 const d=raw as Record<string,unknown>,values=[d.MessageStatus,d.status].filter(v=>v!==undefined)
 const state=(x:unknown)=>{
  if(typeof x!=='string')return 'UNKNOWN'
  const s=x.trim().toUpperCase()
  if(['DELIVERED','DELIVRD'].includes(s))return 'DELIVERED'
  if(['FAILED','REJECTED','EXPIRED','UNDELIV','UNDELIVERED'].includes(s))return 'FAILED'
  if(['ACCEPTED','SUBMITTED','PENDING','QUEUED','SENT'].includes(s))return 'ACCEPTED'
  return 'UNKNOWN'
 }
 if(!values.length)return 'UNKNOWN'
 const states=values.map(state)
 return states.every(x=>x===states[0])?states[0] as ReturnType<typeof smsDeliveryState>:'UNKNOWN'
}

export type SmsTransportConfig={base:string;clientId:string;clientSecret:string;senderId:string}
export function smsTransportConfigValid(c:SmsTransportConfig){
 try{smsBaseUrl(c.base)}catch{return false}
 return [c.clientId,c.clientSecret,c.senderId].every(v=>typeof v==='string'&&v.trim().length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/.test(v))&&!c.clientId.includes(':')
}
export function boundSmsDeliveryState(raw:unknown,expected:string):ReturnType<typeof smsDeliveryState>{
 if(!safeSmsMessageId(expected)||!raw||typeof raw!=='object'||Array.isArray(raw))return 'UNKNOWN'
 const d=raw as Record<string,unknown>,ids=[d.MessageId,d.messageId].filter(x=>x!==undefined)
 if(!ids.length||!ids.every(id=>safeSmsMessageId(id)&&id===expected))return 'UNKNOWN'
 return smsDeliveryState(raw)
}
