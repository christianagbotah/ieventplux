import {hasVerifiedSignInContact} from './identity-contact'
import {SERVICE_CATEGORIES,publicProvider} from './service-directory-policy'
import {eligibleProvider,discoveryRecord,type ProviderState} from './service-provider-lifecycle'
type Profile=ProviderState&{id:string;ownerId:string;displayName:string;community:string;owner:{status:string;deletedAt:Date|null;emailVerifiedAt:Date|null;phoneVerifiedAt?:Date|null;verifiedIdentityPhone?:string|null;phone?:string|null}}
/** Shared by the selector and enquiry creation. Quotations are asynchronous;
 * an approved published service may accept enquiries even while not online. */
export function canEnquireProvider(p:Profile,customerId:string,now:Date){
 return p.ownerId!==customerId&&p.published&&eligibleProvider(p,now)&&SERVICE_CATEGORIES.some(c=>c.id===p.category&&!c.regulated)&&p.owner.status==='ACTIVE'&&!p.owner.deletedAt&&hasVerifiedSignInContact(p.owner)
}
export function enquiryOptions(anchor:Profile,profiles:Profile[],customerId:string,now:Date){
 if(!canEnquireProvider(anchor,customerId,now))return []
 const seen=new Set<string>()
 return [anchor,...profiles].filter(p=>p.ownerId===anchor.ownerId&&canEnquireProvider(p,customerId,now)&&!seen.has(p.id)&&!!seen.add(p.id)).flatMap(p=>{
  const item=publicProvider(discoveryRecord(p),'GH',now)
  return item?[{id:item.id,category:item.category,displayName:item.displayName,community:item.community,availability:item.availability}]:[]
 })
}
