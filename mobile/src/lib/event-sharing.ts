type PublicEventLink={id:string;slug:string;visibility:string;status:string}
export function publicEventLinks(event:PublicEventLink){
 if(event.visibility!=='PUBLIC'||!['PUBLISHED','LIVE','POSTPONED','ENDED'].includes(event.status))return null
 if(!/^[A-Za-z0-9_-]{1,180}$/.test(event.slug)||! /^[A-Za-z0-9_-]{1,128}$/.test(event.id))return null
 return {share:'/#/event/'+encodeURIComponent(event.slug),calendar:'/api/v1/events/'+encodeURIComponent(event.id)+'/ics'}
}
