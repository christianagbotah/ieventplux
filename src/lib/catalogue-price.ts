/** Display a lowest active variant price only when every active variant has a
 * comparable, valid currency and integer amount. Never invent a price. */
export function cataloguePrice<T extends {active:boolean;priceMinor:number;currency:string}>(variants:readonly T[]){
 const active=variants.filter(v=>v.active)
 const first=active[0]
 if(!first||active.some(v=>!Number.isSafeInteger(v.priceMinor)||v.priceMinor<0||!v.currency||v.currency!==first.currency))return null
 const min=active.reduce((a,b)=>a.priceMinor<=b.priceMinor?a:b)
 return {minor:min.priceMinor,currency:min.currency,from:active.some(v=>v.priceMinor!==min.priceMinor)}
}
