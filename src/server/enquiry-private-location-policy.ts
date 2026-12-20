import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto'
import {privateLocationTTL,privateLocationMax,type PrecisePoint,type PrivateLocationAction} from '../../mobile/src/lib/private-location'
const own=(o:Record<string,unknown>,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k))
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid location request');return v as Record<string,unknown>}
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
const session=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
export function parsePrivatePoint(raw:unknown,now:number):PrecisePoint{
 const x=object(raw),{latitude,longitude,accuracy,capturedAt}=x
 if(!own(x,['latitude','longitude','accuracy','capturedAt'])||!finite(latitude)||!finite(longitude)||!finite(accuracy)||!finite(capturedAt)||latitude<4||latitude>12||longitude< -4||longitude>2||accuracy<0||accuracy>200||capturedAt<now-30_000||capturedAt>now+5000)throw Error('A fresh accurate Ghana location is required.')
 return {latitude,longitude,accuracy,capturedAt}
}
export function parsePrivateLocation(raw:unknown,now:number):PrivateLocationAction{
 const x=object(raw)
 if(x.action==='STOP'&&own(x,['action','sessionId'])&&session(x.sessionId))return {action:'STOP',sessionId:x.sessionId}
 if(x.action==='START'&&own(x,['action','consent','point'])&&x.consent===true)return {action:'START',consent:true,point:parsePrivatePoint(x.point,now)}
 if(x.action==='HEARTBEAT'&&own(x,['action','sessionId','point'])&&session(x.sessionId))return {action:'HEARTBEAT',sessionId:x.sessionId,point:parsePrivatePoint(x.point,now)}
 throw Error('Explicit private location consent required.')
}
export function privateDeadline(start:Date,now:Date,availableUntil:Date,quoteExpiresAt:Date){
 const end=Math.min(start.getTime()+privateLocationMax,now.getTime()+privateLocationTTL,availableUntil.getTime(),quoteExpiresAt.getTime())
 return start<=now&&end>now.getTime()?new Date(end):null
}
function key(secret:string){if(secret.length<32)throw Error('Location encryption unavailable');return Buffer.from(hkdfSync('sha256',Buffer.from(secret),Buffer.from('ieventplux.private-enquiry-location.v1'),Buffer.from('coordinates'),32))}
function aad(enquiryId:string,sessionId:string){return Buffer.from(JSON.stringify([enquiryId,sessionId]))}
export function sealPoint(point:PrecisePoint,secret:string,enquiryId:string,sessionId:string){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(secret),iv);c.setAAD(aad(enquiryId,sessionId))
 const data=Buffer.concat([c.update(JSON.stringify(point),'utf8'),c.final()])
 return Buffer.concat([iv,c.getAuthTag(),data]).toString('base64url')
}
export function openPoint(ciphertext:string,secret:string,enquiryId:string,sessionId:string,now:number):PrecisePoint{
 const b=Buffer.from(ciphertext,'base64url'),d=createDecipheriv('aes-256-gcm',key(secret),b.subarray(0,12));d.setAAD(aad(enquiryId,sessionId));d.setAuthTag(b.subarray(12,28))
 const point=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')) as PrecisePoint
 // Older than capture freshness at write is okay only within the independent lease.
 return parsePrivatePoint(point,Math.min(now,point.capturedAt+30_000))
}
