/** Admission decisions are made inside a serializable transaction.
 * A fresh session from the same user occupies the same seat. */
export function mayAdmitViewer(activeIds:readonly string[],userId:string,capacity:number){
 if(!userId||!Number.isSafeInteger(capacity)||capacity<1)return false
 const occupied=new Set(activeIds)
 return occupied.has(userId)||occupied.size<capacity
}
export function simulatorBroadcastAllowed(provider:string,hasClaim:boolean){
 return provider==='simulator'&&!hasClaim
}
