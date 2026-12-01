/** Operational logs/configuration are not broad support or finance data. */
const protectedRoots=['audit','sms','outbox','ops','hubtel','integrations'] as const
export function operationalReadAllowed(role:string,root:string){
 return !(protectedRoots as readonly string[]).includes(root)||role==='SUPER_ADMIN'
}
export const auditSummarySelect={id:true,actorLabel:true,action:true,entityType:true,entityId:true,createdAt:true} as const
export const deliverySummarySelect={id:true,channel:true,status:true,provider:true,purpose:true,segmentsCount:true,createdAt:true} as const
export const outboxSummarySelect={id:true,type:true,status:true,runAt:true,attempts:true,maxAttempts:true,createdAt:true,completedAt:true} as const
export function adminLogPage(params:URLSearchParams){
 const rawPage=params.get('page')??'1',rawSize=params.get('pageSize')??'50'
 if(!/^\d{1,5}$/.test(rawPage)||!/^\d{1,3}$/.test(rawSize))return null
 const page=Number(rawPage),pageSize=Number(rawSize)
 if(page<1||page>10000||pageSize<1||pageSize>100)return null
 return {page,pageSize,offset:(page-1)*pageSize}
}
