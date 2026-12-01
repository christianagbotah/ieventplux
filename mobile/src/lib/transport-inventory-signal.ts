// Local invalidation carries no records or invitation credentials.
const subscribers=new Map<string,Set<()=>void>>()
const key=(owner:string,providerId:string)=>JSON.stringify([owner,providerId])
export function subscribeTransportInventory(owner:string,providerId:string,listener:()=>void){
 const k=key(owner,providerId),listeners=subscribers.get(k)??new Set<()=>void>()
 listeners.add(listener);subscribers.set(k,listeners)
 return ()=>{listeners.delete(listener);if(!listeners.size&&subscribers.get(k)===listeners)subscribers.delete(k)}
}
export function invalidateTransportInventory(owner:string,providerId:string){
 for(const listener of [...(subscribers.get(key(owner,providerId))??[])])listener()
}
