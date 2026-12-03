export type CataloguePreview={title:string;city:string|null;startsAt:Date}
export function catalogueConciergeReply(items:CataloguePreview[],query:string){
 if(/\b(refund|password|payout|payment|ticket|order)s?\b/i.test(query))return 'For account-specific assistance, open My Tickets, Orders, Account or event support. I cannot confirm a payment, refund or booking here.'
 if(!items.length)return 'No matching upcoming public events were found in the current catalogue. Try another city, category or date in Discover.'
 return ['Catalogue matches (not AI-generated; availability is unconfirmed):',...items.slice(0,5).map(e=>e.title+' — '+(e.city||'Online / location unspecified')+' · '+e.startsAt.toISOString().slice(0,10)),'Open Discover to check current event information and ticket availability.'].join('\n')
}
