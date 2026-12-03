export type CataloguePreview={title:string;city:string|null;startsAt:Date}
export type ConciergeLocalIntent='SUPPORT'|'GREETING'|'CATALOGUE'
/** Account support requests never require a model or public catalogue lookup.
 * A generic event/ticket search is not necessarily an account-support request. */
export function conciergeLocalIntent(query:string):ConciergeLocalIntent{
 const q=query.trim()
 if(/^(hi|hello|hey|good (morning|afternoon|evening))[!.\s]*$/i.test(q))return 'GREETING'
 if(/\b(refund|refunds|password|passwords|payout|payouts|otp|verification code|chargeback|chargebacks)\b/i.test(q)||/\b(my|our)\s+(payment|payments|ticket|tickets|order|orders|booking|bookings|account)\b/i.test(q)||/\b(payment|checkout|order|booking)\s+(failed|failure|problem|error|pending|status|missing)\b/i.test(q))return 'SUPPORT'
 return 'CATALOGUE'
}
export function catalogueConciergeReply(items:CataloguePreview[],query:string){
 const intent=conciergeLocalIntent(query)
 if(intent==='SUPPORT')return 'For account-specific assistance, open My Tickets, Orders, Account or event support. Do not share passwords, verification codes or payment credentials. I cannot confirm a payment, refund or booking here.'
 if(intent==='GREETING')return 'Hello! I can help you find public events. Tell me your preferred city, date, category or whether you want free or paid events.'
 if(!items.length)return 'No matching upcoming public events were found in the current catalogue. Try another city, category or date in Discover.'
 return ['Catalogue matches (not AI-generated; availability is unconfirmed):',...items.slice(0,5).map(e=>e.title+' — '+(e.city||'Online / location unspecified')+' · '+e.startsAt.toISOString().slice(0,10)),'Open Discover to check current event information and ticket availability.'].join('\n')
}
