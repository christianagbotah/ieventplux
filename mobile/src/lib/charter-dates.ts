/** Exact Ghana wall time; use identical validation on web and native. */
function utc(value:string){
 const slot=value.replace(' ','T')
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot))return null
 const iso=slot+':00.000Z',d=new Date(iso)
 return Number.isFinite(d.getTime())&&d.toISOString()===iso?iso:null
}
export function charterDates(departure:string,returnAt:string,now=Date.now()){
 const start=utc(departure),end=returnAt?utc(returnAt):null
 if(!start||(returnAt&&!end))return null
 const t=Date.parse(start)
 if(t<now+3600000||t>now+365*86400000||(end&&(Date.parse(end)<=t||Date.parse(end)>t+30*86400000)))return null
 return {departureAt:start,returnAt:end}
}
