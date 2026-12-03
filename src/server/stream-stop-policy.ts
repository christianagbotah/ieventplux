/** A pending stop is durable even before provider identity is reconciled.
 * A current organizer owner may request a stop after ownership transfer.
 * Only the internal processor can mark a bound input stopped. */
type StopClaim={accountId:string;operationId:string;inputId:string|null;state:string;stopRequestedAt:Date|null;updatedAt:Date}
export function mayRequestStreamStop(row:(StopClaim&{broadcast:{event:{org:{ownerId:string}}}})|null,userId:string){
 return Boolean(row&&row.broadcast.event.org.ownerId===userId&&['CLAIMED','UNKNOWN','DISABLED','STOPPED'].includes(row.state))
}
export function mayProcessStreamStop(row:StopClaim|null,accountId:string,configuredAccount:string|undefined){
 return Boolean(row&&accountId===configuredAccount&&row.accountId===accountId&&row.state==='DISABLED'&&row.inputId&&row.stopRequestedAt)
}
export function verifiedStreamStop(inputId:string,evidence:{inputId:string;enabled:boolean;status:string}){
 return evidence.inputId===inputId&&evidence.enabled===false&&evidence.status==='NOT_CONNECTED'
}
