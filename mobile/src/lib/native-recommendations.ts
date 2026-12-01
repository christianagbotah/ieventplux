import type {DiscoveryEventCard} from '../api/client'
export type NativeRecommendationResult={items:DiscoveryEventCard[];reasons:Record<string,string>;personalized:boolean;source:string;note?:string|null}
export function validatedRecommendations(result:NativeRecommendationResult,consented:boolean){
 if(!result||result.source!=='CATALOGUE'||typeof result.personalized!=='boolean'||!Array.isArray(result.items)||result.items.length>4||!result.reasons||typeof result.reasons!=='object'||Array.isArray(result.reasons))return null
 const ids=new Set<string>()
 for(const row of result.items){if(!row?.id||typeof row.title!=='string'||!Number.isFinite(Date.parse(row.startsAt))||ids.has(row.id))return null;ids.add(row.id)}
 const reasons=Object.entries(result.reasons)
 if(reasons.some(([id,text])=>!ids.has(id)||typeof text!=='string'||text.length>180))return null
 if(result.personalized!==(reasons.length>0)||(!consented&&result.personalized))return null
 return result
}
