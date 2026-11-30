import {parseQuoteSelections,MarketplaceQuoteError} from './marketplace-quote-policy'
import {createHash} from 'node:crypto'

export function parsePurchaseRequest(raw:unknown){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MarketplaceQuoteError('A reviewed basket is required.')
  const x=raw as Record<string,unknown>
  if(Object.keys(x).some(k=>!['items','requestKey','expectedTotalMinor'].includes(k)))
    throw new MarketplaceQuoteError('Unexpected purchase request fields.')
  if(typeof x.requestKey!=='string'||!/^[A-Za-z0-9_-]{16,100}$/.test(x.requestKey))
    throw new MarketplaceQuoteError('A unique request key is required.')
  if(typeof x.expectedTotalMinor!=='number'||!Number.isSafeInteger(x.expectedTotalMinor)||x.expectedTotalMinor<1||x.expectedTotalMinor>100_000_000)
    throw new MarketplaceQuoteError('Review the current basket total first.')
  if(!Array.isArray(x.items))throw new MarketplaceQuoteError('A reviewed basket is required.')
  const reviewed=x.items.map(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new MarketplaceQuoteError('Invalid item.')
    const item=entry as Record<string,unknown>
    if(Object.keys(item).some(k=>!['variantId','quantity','expectedUnitPriceMinor'].includes(k))||
      typeof item.expectedUnitPriceMinor!=='number'||!Number.isSafeInteger(item.expectedUnitPriceMinor)||item.expectedUnitPriceMinor<1||item.expectedUnitPriceMinor>100_000_000)
      throw new MarketplaceQuoteError('Review each current item price.')
    return {variantId:item.variantId,quantity:item.quantity,expectedUnitPriceMinor:item.expectedUnitPriceMinor}
  })
  const items=parseQuoteSelections({items:reviewed.map(({variantId,quantity})=>({variantId,quantity}))})
    .map((item,i)=>({...item,expectedUnitPriceMinor:reviewed[i]!.expectedUnitPriceMinor}))
    .sort((a,b)=>a.variantId.localeCompare(b.variantId))
  if(items.reduce((sum,item)=>sum+item.quantity*item.expectedUnitPriceMinor,0)!==x.expectedTotalMinor)
    throw new MarketplaceQuoteError('Reviewed prices do not match the basket total.')
  const fingerprint=createHash('sha256').update(JSON.stringify({items,total:x.expectedTotalMinor})).digest('hex')
  return {items,requestKey:x.requestKey,expectedTotalMinor:x.expectedTotalMinor,fingerprint}
}

export function assertReviewedPrices(input:ReturnType<typeof parsePurchaseRequest>,quote:{totalMinor:number;items:{variantId:string;unitPriceMinor:number}[]}){
  if(quote.totalMinor!==input.expectedTotalMinor||input.items.some(i=>quote.items.find(q=>q.variantId===i.variantId)?.unitPriceMinor!==i.expectedUnitPriceMinor))
    throw new MarketplaceQuoteError('Prices changed. Review the basket again before submitting.')
}

export type PurchaseRequestDecision='ACKNOWLEDGED'|'DECLINED'|'WITHDRAWN'
export function parseRequestDecision(raw:unknown):PurchaseRequestDecision{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new MarketplaceQuoteError('A request decision is required.')
 const input=raw as Record<string,unknown>
 if(Object.keys(input).length!==1||!['ACKNOWLEDGED','DECLINED','WITHDRAWN'].includes(String(input.status)))
   throw new MarketplaceQuoteError('Choose a valid purchase request decision.')
 if(input.status!=='ACKNOWLEDGED'&&input.status!=='DECLINED'&&input.status!=='WITHDRAWN')throw new MarketplaceQuoteError('Invalid decision.')
 return input.status
}
export function decisionAllowed(role:'seller'|'buyer',current:string,next:PurchaseRequestDecision){
 if(role==='seller'&&next!=='ACKNOWLEDGED'&&next!=='DECLINED')return false
 if(role==='buyer'&&next!=='WITHDRAWN')return false
 if(current===next)return true
 return current==='REQUESTED'||(current==='ACKNOWLEDGED'&&(next==='DECLINED'||next==='WITHDRAWN'))
}

/** Private, exact request destination. The detail endpoint independently checks the session. */
export function purchaseRequestNotificationLink(id:string){
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))throw new Error('Invalid purchase request identifier')
 return '#/purchase-requests/'+id
}

/** Only the other participant receives a private in-app notification. */
export function requestNotification(status:'REQUESTED'|PurchaseRequestDecision){
 switch(status){
  case 'REQUESTED':return {type:'MARKETPLACE_REQUEST',title:'New purchase request',body:'A customer has submitted a non-binding purchase request. Open the request to review the exact selection.'}
  case 'ACKNOWLEDGED':return {type:'MARKETPLACE_REQUEST',title:'Seller acknowledged your request',body:'The seller has reviewed your request. No order has been confirmed and no stock or payment is held.'}
  case 'DECLINED':return {type:'MARKETPLACE_REQUEST',title:'Purchase request declined',body:'The seller declined your request. No payment or inventory reservation was created.'}
  case 'WITHDRAWN':return {type:'MARKETPLACE_REQUEST',title:'Purchase request withdrawn',body:'The customer withdrew their request. No payment or inventory reservation was created.'}
 }
}
