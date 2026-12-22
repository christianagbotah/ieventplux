import {parseCalendarDate} from './calendar-date'

export type PickerKind='date'|'time'|'datetime'
const validTime=(value:string)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)

export function pickerParts(kind:PickerKind,value:string){
 const [date='',time='']=kind==='datetime'?value.split(/[ T]/):kind==='date'?[value,'']:['',value]
 return {date:parseCalendarDate(date)?date:'',time:validTime(time)?time:''}
}

export function pickerValue(kind:PickerKind,date:string,time:string):string|null{
 if(kind!=='time'&&!parseCalendarDate(date))return null
 if(kind!=='date'&&!validTime(time))return null
 return kind==='date'?date:kind==='time'?time:date+' '+time
}

export function inDateRange(value:string,min?:string,max?:string){
 return parseCalendarDate(value)!==null&&(!min||value>=min)&&(!max||value<=max)
}
