/** Explicit Ghana closing date, end of day in UTC; reject rollover and expired dates. */
export function vacancyDeadline(value:string,now=new Date()):string|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null
 const d=new Date(value+'T23:59:00.000Z')
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value||d.getTime()<=now.getTime()||d.getTime()-now.getTime()>90*86400000)return null
 return d.toISOString()
}
