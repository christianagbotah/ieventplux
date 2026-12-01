/** Review the response without storing, logging or transforming the one-time code. */
export function validDriverInvitation(value:unknown,now=Date.now()):value is {token:string;item:{id:string;expiresAt:string;state:'INVITED'};dispatchEnabled:false;certificationEnabled:false}{
 if(!value||typeof value!=='object')return false
 const r=value as {token?:unknown;item?:{id?:unknown;expiresAt?:unknown;state?:unknown};dispatchEnabled?:unknown;certificationEnabled?:unknown}
 const expiry=typeof r.item?.expiresAt==='string'?Date.parse(r.item.expiresAt):NaN
 return typeof r.token==='string'&&/^[A-Za-z0-9_-]{32}$/.test(r.token)&&typeof r.item?.id==='string'&&!!r.item.id&&r.item.state==='INVITED'&&Number.isFinite(expiry)&&expiry>now&&expiry<=now+31*60000&&r.dispatchEnabled===false&&r.certificationEnabled===false
}
