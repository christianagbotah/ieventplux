export const JOB_TYPES=['FULL_TIME','PART_TIME','CONTRACT','INTERNSHIP','TEMPORARY'] as const
const KEYS=['orgId','title','description','city','employmentType','applicationInstructions','closesAt'] as const
function clean(value:unknown,min:number,max:number){
 if(typeof value!=='string')throw Error('Invalid text')
 const text=value.trim()
 if(text.length<min||text.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text))throw Error('Invalid text')
 return text
}
export function parseJobListing(raw:unknown,now=new Date()){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!(KEYS as readonly string[]).includes(k)))throw Error('Invalid listing fields')
 const v=raw as Record<string,unknown>
 if(typeof v.employmentType!=='string'||!(JOB_TYPES as readonly string[]).includes(v.employmentType))throw Error('Invalid employment type')
 if(typeof v.closesAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v.closesAt))throw Error('UTC deadline required')
 const closesAt=new Date(v.closesAt),canonical=v.closesAt.includes('.')?v.closesAt:v.closesAt.replace('Z','.000Z')
 if(!Number.isFinite(closesAt.getTime())||closesAt.toISOString()!==canonical||closesAt<=now||closesAt.getTime()-now.getTime()>90*86400000)throw Error('Deadline must be within 90 days')
 return {orgId:clean(v.orgId,1,100),title:clean(v.title,3,100),description:clean(v.description,30,3000),city:clean(v.city,2,80),employmentType:v.employmentType,applicationInstructions:clean(v.applicationInstructions,10,600),closesAt,country:'GH'}
}
export function jobReviewTransition(status:string,action:unknown,reason:unknown,closesAt:Date,now:Date){
 const note=clean(reason,10,500)
 if(action==='APPROVE'&&status==='PENDING'&&closesAt>now)return {status:'PUBLISHED',publishedAt:now,reason:note}
 if(action==='REJECT'&&['PENDING','PUBLISHED'].includes(status))return {status:'REJECTED',publishedAt:null,reason:note}
 throw Error('Listing cannot be reviewed in its current state')
}
export function jobPublicWhere(now:Date){
 return {status:'PUBLISHED',publishedAt:{not:null,lte:now},closesAt:{gt:now},org:{status:'ACTIVE',verifiedAt:{not:null},deletedAt:null,country:'GH',owner:{status:'ACTIVE',emailVerifiedAt:{not:null},deletedAt:null}}}
}
