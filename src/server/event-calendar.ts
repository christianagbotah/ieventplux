/** RFC 5545 TEXT escaping, including bare CR and control characters.
 * Fold by UTF-8 bytes, never in the middle of a Unicode code point. */
export function calendarText(value:string):string{
 return value.replace(/\r\n|\r|\n/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n')
}
export function calendarFold(line:string):string{
 const encoder=new TextEncoder()
 let result='',bytes=0
 for(const char of line){
  const size=encoder.encode(char).length
  if(bytes+size>75){result+='\r\n ';bytes=1}
  result+=char;bytes+=size
 }
 return result
}
/** Organizer CN is a parameter, not a TEXT property (RFC 6868). */
export function calendarParameter(value:string):string{
 return '"'+value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\^/g,'^^').replace(/\r\n|\r|\n/g,'^n').replace(/"/g,"^'")+'"'
}
export function calendarEmail(value:string|null|undefined):string|null{
 if(!value||value.length>160||!/^[A-Za-z0-9.!#$%&'*+\x2f=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(value))return null
 // The address is a URI; encode URI delimiters in the local part.
 const at=value.lastIndexOf('@')
 return encodeURIComponent(value.slice(0,at))+'@'+value.slice(at+1)
}
export function calendarEventUrl(appUrl:string,slug:string):string{
 const url=new URL(appUrl)
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Invalid public application URL')
 url.search='';url.hash='/event/'+encodeURIComponent(slug)
 return url.toString()
}
