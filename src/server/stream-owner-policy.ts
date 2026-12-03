/** No delegated or former owner may reveal credentials from a stale claim. */
export type OwnerClaim={ownerId:string;accountId:string;inputId:string|null;state:string;operationId:string;updatedAt:Date;stopRequestedAt:Date|null;broadcast:{status:string;event:{status:string;deletedAt:Date|null;org:{ownerId:string;status:string;deletedAt:Date|null}}}}
export function mayRevealDisabledIngest(row:OwnerClaim|null,userId:string,accountId:string){
 return Boolean(row&&row.ownerId===userId&&row.accountId===accountId&&row.state==='DISABLED'&&!row.stopRequestedAt&&row.inputId&&row.broadcast.status==='SCHEDULED'&&!row.broadcast.event.deletedAt&&!row.broadcast.event.org.deletedAt&&row.broadcast.event.org.status==='ACTIVE'&&row.broadcast.event.org.ownerId===userId&&['PUBLISHED','LIVE'].includes(row.broadcast.event.status))
}
export function unchangedOwnerClaim(a:OwnerClaim,b:OwnerClaim|null,userId:string,accountId:string){
 return Boolean(b&&mayRevealDisabledIngest(b,userId,accountId)&&a.operationId===b.operationId&&a.inputId===b.inputId&&a.updatedAt.getTime()===b.updatedAt.getTime())
}
