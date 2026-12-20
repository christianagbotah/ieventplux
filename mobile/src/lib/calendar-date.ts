export type CalendarMonth={year:number;month:number}
export const padDate=(n:number)=>String(n).padStart(2,'0')
export function calendarDate(year:number,month:number,day:number){return year+'-'+padDate(month)+'-'+padDate(day)}
export function parseCalendarDate(value:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null
 const year=Number(value.slice(0,4)),month=Number(value.slice(5,7)),day=Number(value.slice(8,10))
 if(year<1900||year>2199||month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate())return null
 return {year,month,day}
}
export function moveCalendarMonth(cursor:CalendarMonth,delta:number,minYear=1900,maxYear=2199):CalendarMonth{
 const next=Math.max(minYear*12,Math.min(maxYear*12+11,cursor.year*12+cursor.month-1+delta))
 return {year:Math.floor(next/12),month:next%12+1}
}
export function calendarDays({year,month}:CalendarMonth){
 const offset=new Date(Date.UTC(year,month-1,1)).getUTCDay(),count=new Date(Date.UTC(year,month,0)).getUTCDate()
 return Array.from({length:42},(_,i)=>i>=offset&&i<offset+count?calendarDate(year,month,i-offset+1):null)
}
