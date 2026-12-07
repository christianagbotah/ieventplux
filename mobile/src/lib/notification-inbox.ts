/** Only route notification links to explicitly supported internal native destinations.
 * Never open arbitrary URLs, raw HTML, or web redirects from persisted alerts.
 */
import {meetingLinkId} from './personal-meeting-links'
export type AlertDestination = {screen:'ServiceEnquiries'}|{screen:'PersonalMeetings';meetingId?:string}|{screen:'EventDetail';eventId:string}|{screen:'MyTickets';segment:'tickets'|'orders';receiptRef?:string}|{screen:'MarketplaceStore';slug:string}|{screen:'DirectMessages';id:string}|{screen:'PurchaseRequests';id:string}
export function alertDestination(link:string|null|undefined):AlertDestination|null{
 if(!link)return null
 const path=link.startsWith('#')?link.slice(1):link
 const order=/^\/order\/(ORD-[A-F0-9]{10})$/.exec(path)
 if(order?.[1])return {screen:'MyTickets',segment:'orders',receiptRef:order[1]}
 if(path==='/services/enquiries')return {screen:'ServiceEnquiries'}
 const purchase=/^\/purchase-requests\/([A-Za-z0-9_-]{1,100})$/.exec(path)
 if(purchase?.[1])return {screen:'PurchaseRequests',id:purchase[1]}
 const event=/^\/event\/([A-Za-z0-9_-]{1,128})$/.exec(path)
 if(event?.[1])return {screen:'EventDetail',eventId:event[1]}
 const store=/^\/shop\/([A-Za-z0-9_-]{1,128})$/.exec(path)
 if(store?.[1])return {screen:'MarketplaceStore',slug:store[1]}
 const message=/^\/messages\/([A-Za-z0-9_-]{1,128})$/.exec(path)
 if(message?.[1])return {screen:'DirectMessages',id:message[1]}
 if(path==='/personal-meetings')return {screen:'PersonalMeetings'}
 const meeting=meetingLinkId(path.startsWith('/personal-meetings/')?path.slice('/personal-meetings/'.length):undefined)
 if(meeting)return {screen:'PersonalMeetings',meetingId:meeting}
 if(path==='/me?tab=tickets')return {screen:'MyTickets',segment:'tickets'}
 if(path==='/me?tab=orders')return {screen:'MyTickets',segment:'orders'}
 return null
}
export function mergeAlerts<T extends {id:string}>(older:T[],incoming:T[]):T[]{
 const seen=new Set(older.map(item=>item.id))
 return [...older,...incoming.filter(item=>{if(seen.has(item.id))return false;seen.add(item.id);return true})]
}

/** A cursor must point at the final row of this account-scoped server page. */
export function nextAlertCursor(page:{items:{id:string}[];hasMore?:boolean;nextCursor?:string|null},before:string|null):string|null{
 if(!page.hasMore)return null
 const next=page.nextCursor
 if(typeof next!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(next)||next===before||page.items[page.items.length-1]?.id!==next)throw Error('Notification history changed. Refresh to continue.')
 return next
}
