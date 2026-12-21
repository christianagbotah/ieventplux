import {hasVerifiedSignInContact} from './identity-contact'
import {SERVICE_CATEGORIES} from './service-directory-policy'
import {eligibleProvider,type ProviderState} from './service-provider-lifecycle'
export type FeatureCandidate=ProviderState&{featuredUntil:Date|null;owner:{status:string;emailVerifiedAt:Date|null;phoneVerifiedAt?:Date|null;verifiedIdentityPhone?:string|null;phone?:string|null;deletedAt:Date|null}}
export function canFeature(p:FeatureCandidate,now:Date){
 return p.published&&eligibleProvider(p,now)&&SERVICE_CATEGORIES.some(c=>c.id===p.category&&!c.regulated)&&p.owner.status==='ACTIVE'&&!p.owner.deletedAt&&hasVerifiedSignInContact(p.owner)
}
export function featureDecision(p:FeatureCandidate,raw:unknown,now:Date){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid decision')
 const x=raw as Record<string,unknown>
 if(typeof x.reason!=='string'||x.reason.trim().length<10||x.reason.trim().length>500)throw Error('Review reason required')
 if(x.action==='REMOVE'&&Object.keys(x).length===2)return {featuredUntil:null,reason:x.reason.trim()}
 if(x.action==='FEATURE'&&Object.keys(x).length===3&&typeof x.days==='number'&&Number.isInteger(x.days)&&x.days>=1&&x.days<=14&&canFeature(p,now))return {featuredUntil:new Date(now.getTime()+x.days*86400000),reason:x.reason.trim()}
 throw Error('Only eligible published providers may be featured for 1–14 days.')
}
export function featuredProvider(p:FeatureCandidate,now:Date){
 return canFeature(p,now)&&!!p.featuredUntil&&p.featuredUntil>now
}
