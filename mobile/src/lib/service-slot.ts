/** Ghana wall time is UTC; reject impossible dates rather than normalizing. */
export function serviceSlot(slot:string,duration:number,now=Date.now()):string|null{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot)||!Number.isInteger(duration)||duration<15||duration>480||duration%15!==0)return null
 const iso=slot+':00.000Z',date=new Date(iso)
 if(!Number.isFinite(date.getTime())||date.toISOString()!==iso||date.getTime()<now+30*60000||date.getTime()>now+30*86400000)return null
 return iso
}
export function appointmentStatus(action:string){return ({CONFIRM:'CONFIRMED',DECLINE:'DECLINED',CANCEL:'CANCELLED'} as Record<string,string>)[action]}
