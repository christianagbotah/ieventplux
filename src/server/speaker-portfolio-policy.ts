/** Optional organizer-supplied information. Contact permission defaults off. */
function optionalText(value:unknown,max:number){
 if(value==null||value==='')return null
 if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw new Error('Invalid speaker profile field.')
 return value.trim()||null
}
export function speakerLink(value:unknown){
 const raw=optionalText(value,500)
 if(!raw)return null
 if(!/^https:\/\//i.test(raw)||/[\s\\]/.test(raw))throw new Error('Use a full HTTPS link.')
 const u=new URL(raw)
 if(u.protocol!=='https:'||u.username||u.password||u.port||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(u.hostname)||/\.(local|localhost)$/i.test(u.hostname))throw new Error('Use a public HTTPS profile link.')
 return u.toString()
}
export function speakerPortfolioPayload(input:Record<string,unknown>){
 const contactConsent=input.contactConsent===true
 const email=contactConsent?optionalText(input.contactEmail,254):null
 const phone=contactConsent?optionalText(input.contactPhone,30):null
 if(email&&!/^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email))throw new Error('Invalid public email.')
 if(phone&&!/^\+?[0-9][0-9 ()-]{6,24}$/.test(phone))throw new Error('Invalid public telephone.')
 return {professionalTitle:optionalText(input.professionalTitle,160),affiliation:optionalText(input.affiliation,160),websiteUrl:speakerLink(input.websiteUrl),portfolioUrl:speakerLink(input.portfolioUrl),linkedinUrl:speakerLink(input.linkedinUrl),facebookUrl:speakerLink(input.facebookUrl),instagramUrl:speakerLink(input.instagramUrl),youtubeUrl:speakerLink(input.youtubeUrl),contactConsent,contactEmail:email,contactPhone:phone}
}
export function publicSpeaker<T extends {contactConsent:boolean;contactEmail:string|null;contactPhone:string|null}>(person:T){
 const {contactConsent,contactEmail,contactPhone,...rest}=person
 return {...rest,contactEmail:contactConsent?contactEmail:null,contactPhone:contactConsent?contactPhone:null}
}
