export type RecommendationSignals={categories:readonly string[];cities:readonly string[];organizers:readonly string[];excluded:readonly string[]}
export type RecommendationCandidate={id:string;categorySlug:string;city:string|null;orgId:string;startsAt:Date;ticketTypes:readonly {soldCount:number}[]}
export function rankRecommendations<T extends RecommendationCandidate>(candidates:readonly T[],signals?:RecommendationSignals){
 const eligible=candidates.filter(c=>!signals?.excluded.includes(c.id))
 const scored=eligible.map(c=>{
  const org=!!signals?.organizers.includes(c.orgId),category=!!signals?.categories.includes(c.categorySlug),city=!!(c.city&&signals?.cities.includes(c.city))
  const reason=org?'Matches an organizer in your selected history.':category?'Matches a category in your selected history.':city?'Matches a city in your selected history.':null
  return {c,score:Number(org)*4+Number(category)*3+Number(city),reason,sold:c.ticketTypes.reduce((sum,t)=>sum+Math.max(0,t.soldCount),0)}
 }).sort((a,b)=>b.score-a.score||b.sold-a.sold||a.c.startsAt.getTime()-b.c.startsAt.getTime()||a.c.id.localeCompare(b.c.id))
 const used=new Set<string>(),categories=new Map<string,number>()
 const picked:typeof scored=[]
 for(const item of scored){
  if(used.has(item.c.id)||(categories.get(item.c.categorySlug)??0)>=2)continue
  used.add(item.c.id);categories.set(item.c.categorySlug,(categories.get(item.c.categorySlug)??0)+1);picked.push(item)
  if(picked.length===4)break
 }
 const reasons:Record<string,string>={}
 for(const item of picked)if(item.reason)reasons[item.c.id]=item.reason
 return {items:picked.map(item=>item.c),reasons,personalized:Object.keys(reasons).length>0}
}
