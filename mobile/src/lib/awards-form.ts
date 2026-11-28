import {formatLocalDraftDateTime,parseDeviceLocalDateTime} from './organizer-event-form'
export type Visibility='LIVE'|'AFTER_CLOSE'|'HIDDEN'
export type NomineeForm={name:string;bio:string;photoUrl:string}
export type CategoryForm={title:string;nominees:NomineeForm[]}
export type AwardForm={title:string;description:string;startDate:string;startTime:string;endDate:string;endTime:string;resultsVisibility:Visibility;categories:CategoryForm[]}
export type AwardPayload={title:string;description:string;votingStartsAt:string;votingEndsAt:string;votingMethod:'FREE';resultsVisibility:Visibility;categories:CategoryForm[]}
export const blankNominee=():NomineeForm=>({name:'',bio:'',photoUrl:''})
export const blankCategory=():CategoryForm=>({title:'',nominees:[blankNominee(),blankNominee()]})
export function blankAward(now=Date.now()):AwardForm{const a=formatLocalDraftDateTime(new Date(now+900000).toISOString()),b=formatLocalDraftDateTime(new Date(now+7*86400000).toISOString());return {title:'',description:'',startDate:a.date,startTime:a.time,endDate:b.date,endTime:b.time,resultsVisibility:'AFTER_CLOSE',categories:[blankCategory()]}}
function clean(s:string){return s.trim()}
export function awardPayload(f:AwardForm,now=Date.now()):{payload:AwardPayload;error:null}|{payload:null;error:string}{
 const fail=(error:string)=>({payload:null,error} as const),title=clean(f.title),description=clean(f.description),a=parseDeviceLocalDateTime(f.startDate,f.startTime),b=parseDeviceLocalDateTime(f.endDate,f.endTime)
 if(title.length<4||title.length>120||description.length>1200)return fail('Enter a competition title of 4–120 characters and a description up to 1,200 characters.')
 if(!a||!b||a.getTime()<now-120000||b.getTime()-a.getTime()<=300000||b.getTime()-a.getTime()>370*86400000)return fail('Enter a valid future voting window, longer than five minutes and no more than 370 days.')
 if(!['LIVE','AFTER_CLOSE','HIDDEN'].includes(f.resultsVisibility)||f.categories.length<1||f.categories.length>12)return fail('Choose results visibility and 1–12 award categories.')
 let total=0;const names=new Set<string>(),categories:CategoryForm[]=[]
 for(const c of f.categories){const name=clean(c.title),key=name.toLocaleLowerCase('en');if(name.length<2||name.length>90||names.has(key)||c.nominees.length<2||c.nominees.length>24)return fail('Each category must have a unique 2–90 character name and 2–24 nominees.');names.add(key);total+=c.nominees.length;const seen=new Set<string>(),nominees:NomineeForm[]=[];for(const n of c.nominees){const name=clean(n.name),bio=clean(n.bio),photoUrl=clean(n.photoUrl),key=name.toLocaleLowerCase('en');if(name.length<2||name.length>100||seen.has(key)||bio.length>450)return fail('Nominees need unique names in each category and biographies up to 450 characters.');seen.add(key);if(photoUrl){try{const u=new URL(photoUrl);if(u.protocol!=='https:'||u.username||u.password||u.hash||photoUrl.length>1800)throw Error()}catch{return fail('Use a valid HTTPS photo URL or leave it blank.')}}nominees.push({name,bio,photoUrl})}categories.push({title:name,nominees})}
 if(total>150)return fail('Use at most 150 nominees per competition.')
 return {payload:{title,description,votingStartsAt:a.toISOString(),votingEndsAt:b.toISOString(),votingMethod:'FREE',resultsVisibility:f.resultsVisibility,categories},error:null}
}
