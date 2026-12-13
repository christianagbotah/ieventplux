/** Replay grants reserve two viewer-minutes. This local ceiling is not provider billing. */
export function configuredReplayBudget(raw:unknown):number|null{
 if(typeof raw!=='string'||!/^\d{1,10}$/.test(raw))return null
 const limit=Number(raw)
 return limit>=2&&limit<=2147483647?limit:null
}
