type LinkedEvent={id:string;slug:string;title:string;orgId:string;visibility:string;status:string;deletedAt:Date|null;startsAt:Date;org:{status:string;deletedAt:Date|null}}
export function publicNextEvent(event:LinkedEvent|null,orgId:string,sourceEventId:string,now:Date){
 if(!event||event.id===sourceEventId||event.orgId!==orgId||event.visibility!=='PUBLIC'||event.deletedAt||event.org.deletedAt||event.org.status!=='ACTIVE'||event.status!=='PUBLISHED'||event.startsAt<=now)return null
 return {id:event.id,slug:event.slug,title:event.title}
}
