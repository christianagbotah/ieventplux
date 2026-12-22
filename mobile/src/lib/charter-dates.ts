/** Exact Ghana wall time; use identical validation on web and native. */
function utc(value:string){
 const slot=value.replace(' ','T')
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot))return null
 const iso=slot+':00.000Z',d=new Date(iso)
 return Number.isFinite(d.getTime())&&d.toISOString()===iso?iso:null
}
const minute=60_000,day=86_400_000
const wallTime=(timestamp:number)=>new Date(timestamp).toISOString().slice(0,16)

/** Bounds are Ghana wall-clock minutes (UTC+0), not the handset timezone. */
export function charterPickerLimits(departure:string,now=Date.now()){
 const start=utc(departure)
 const first=Math.ceil((now+60*minute)/minute)*minute,last=now+365*day
 const selected=start?Date.parse(start):null
 return {
  departure:{min:wallTime(first),max:wallTime(last)},
  returnAt:{min:wallTime(selected===null?first+minute:selected+minute),max:wallTime((selected??last)+30*day)}
 }
}

export function charterDateFields(departure:string,returnAt:string){
 const start=utc(departure),end=returnAt?utc(returnAt):null
 if(!start||(returnAt&&!end))return null
 const t=Date.parse(start)
 if(end&&(Date.parse(end)<=t||Date.parse(end)>t+30*86400000))return null
 return {departureAt:start,returnAt:end}
}

export function charterDates(departure:string,returnAt:string,now=Date.now()){
 const fields=charterDateFields(departure,returnAt)
 if(!fields)return null
 const t=Date.parse(fields.departureAt)
 return t>=now+3600000&&t<=now+365*86400000?fields:null
}
export function charterRequestFields(input:{title:string;originAreaId:string;destinationAreaId:string;departure:string;returnAt:string;passengers:string},previousFingerprint:string|undefined,now=Date.now()){
 const dates=charterDateFields(input.departure,input.returnAt),title=input.title.trim()
 if(!dates||!input.originAreaId||!input.destinationAreaId||title.length<2||title.length>100||!/^\d{1,4}$/.test(input.passengers)||Number(input.passengers)<1||Number(input.passengers)>1000)return null
 const body={title,originAreaId:input.originAreaId,destinationAreaId:input.destinationAreaId,...dates,passengers:Number(input.passengers)}
 const fingerprint=JSON.stringify(body)
 if(previousFingerprint!==fingerprint&&!charterDates(input.departure,input.returnAt,now))return null
 return {body,fingerprint}
}
