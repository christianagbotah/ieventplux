/** Treat claims as explicit account actions; only accept a local, bounded path. */
export function validTicketTransferToken(value:unknown):value is string{
 return typeof value==='string'&&/^[a-f0-9]{32}$/.test(value)
}
export function ticketClaimReturn(value:unknown):string|null{
 return typeof value==='string'&&/^\/claim\/[a-f0-9]{32}$/.test(value)?value:null
}
export function ticketClaimLink(origin:string,token:unknown):string|null{
 if(!validTicketTransferToken(token))return null
 try{
  const url=new URL(origin)
  if(url.username||url.password||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))return null
  return url.origin+'/#/claim/'+token
 }catch{return null}
}
export function ticketTransferTokenFromInput(value:string,origin:string):string|null{
 const raw=value.trim()
 if(validTicketTransferToken(raw))return raw
 if(raw.length>512)return null
 try{
  const url=new URL(raw)
  const path=ticketClaimReturn(url.hash.slice(1))
  if(!path)return null
  const token=path.slice('/claim/'.length)
  return ticketClaimLink(origin,token)===raw?token:null
 }catch{return null}
}
