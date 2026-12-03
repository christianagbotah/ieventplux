/** Conservative reservations, not provider metering or a customer invoice. */
export function reserveStreamUsage(minutes:unknown,capacity:unknown,limitMinutes:unknown,limitViewerMinutes:unknown,usedMinutes:unknown,usedViewerMinutes:unknown){
 const values=[minutes,capacity,limitMinutes,limitViewerMinutes,usedMinutes,usedViewerMinutes]
 if(values.some(v=>typeof v!=='number'||!Number.isSafeInteger(v)||v<0))throw Error('Explicit integer stream limits required.')
 const [m,c,l,v,u,w]=values as number[]
 if(m<1||m>240||c<50||c>20000||l<1||v<1||u>l||w>v||m>l-u||m*c>v-w)throw Error('Streaming reservation exceeds approved budget.')
 return {reservedMinutes:m,reservedViewerMinutes:m*c}
}

/** Only protected server configuration can establish the account ceiling.
 * Missing, malformed, foreign-account or unbounded values deny provisioning.
 * These are cumulative local reservation caps, not a provider billing cap. */
export function configuredStreamBudget(accountId:string,config:{accountId?:string;minutes?:string;viewerMinutes?:string}){
 const parse=(v:string|undefined)=>{
  if(typeof v!=='string'||!/^\d{1,10}$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<1||Number(v)>2147483647)throw Error('Explicit bounded server streaming budget required.')
  return Number(v)
 }
 if(!/^[a-f0-9]{32}$/.test(accountId)||config.accountId!==accountId)throw Error('Configured streaming account required.')
 return {maxAccountMinutes:parse(config.minutes),maxAccountViewerMinutes:parse(config.viewerMinutes)}
}
