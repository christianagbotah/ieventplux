export function canScheduleBroadcast(eventStatus:string){return ['DRAFT','SCHEDULED','PUBLISHED','LIVE'].includes(eventStatus)}
export function canStartBroadcast(eventStatus:string,broadcastStatus:string,provider:string){return ['PUBLISHED','LIVE'].includes(eventStatus)&&broadcastStatus==='SCHEDULED'&&provider==='simulator'}
export function validCapacity(value:unknown){return typeof value==='number'&&Number.isSafeInteger(value)&&value>=50&&value<=20000}
export function validPassPrice(value:unknown){return typeof value==='number'&&Number.isSafeInteger(value)&&value>=100&&value<=2147483647}
export function cediPrice(value:string){if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim()))return null;const n=Math.round(Number(value.trim())*100);return validPassPrice(n)?n:null}
export function studioAck(value:unknown,id:string,status:'LIVE'|'ENDED'){
 if(!value||typeof value!=='object')return false
 const row=value as {id?:unknown;status?:unknown;simulated?:unknown;recordingStatus?:unknown}
 return row.id===id&&row.status===status&&row.simulated===true&&(status!=='ENDED'||row.recordingStatus==='AVAILABLE')
}
