/** Reviewed merchandise snapshot, never a confirmed order or a payment. */
export type CheckoutDraft={id:string;status:'PREPARED'|'RELEASED'|'EXPIRED';totalMinor:number;currency:string;unitCount:number;closedAt:string|null}
export type StockHold={id:string;status:'HELD'|'RELEASED'|'EXPIRED';expiresAt:string;releasedAt:string|null;checkoutDraft?:CheckoutDraft|null}
export type PurchaseRequestRow={id:string;status:string;totalMinor:number;currency:string;unitCount:number;createdAt:string;stockHold?:StockHold|null;
  items:{variantId:string;productName:string;variantTitle:string;quantity:number;unitPriceMinor:number;lineMinor:number;currency:string}[]}
export type PurchaseRequestHistory={requests:PurchaseRequestRow[];seller:boolean;stockHoldEnabled?:boolean;checkoutDraftEnabled?:boolean;checkoutEnabled:false;inventoryReserved:false}
export type ReviewedBasket={totalMinor:number;items:{variantId:string;quantity:number;unitPriceMinor:number}[]}
export function purchaseRequestBody(quote:ReviewedBasket,requestKey:string){
  return {requestKey,expectedTotalMinor:quote.totalMinor,items:quote.items.map(item=>({
    variantId:item.variantId,quantity:item.quantity,expectedUnitPriceMinor:item.unitPriceMinor,
  })).sort((a,b)=>a.variantId.localeCompare(b.variantId))}
}
export function purchaseRequestFingerprint(quote:ReviewedBasket){
  return JSON.stringify(purchaseRequestBody(quote,''))
}
export type PurchaseRequestResponse={request:PurchaseRequestRow;replayed:boolean;checkoutEnabled:false;inventoryReserved:false}

export type RequestDecision='ACKNOWLEDGED'|'DECLINED'|'WITHDRAWN'
export function requestStatusLabel(status:string){
 switch(status){
 case 'REQUESTED':return 'Requested · not confirmed'
 case 'ACKNOWLEDGED':return 'Seller acknowledged · not confirmed'
 case 'DECLINED':return 'Declined by seller'
 case 'WITHDRAWN':return 'Withdrawn by buyer'
 default:return 'Unknown status'
 }
}
export function availableRequestDecisions(seller:boolean,status:string):RequestDecision[]{
 if(status==='REQUESTED')return seller?['ACKNOWLEDGED','DECLINED']:['WITHDRAWN']
 if(status==='ACKNOWLEDGED')return seller?['DECLINED']:['WITHDRAWN']
 return []
}
export function decisionLabel(decision:RequestDecision){
 return decision==='ACKNOWLEDGED'?'Acknowledge request':decision==='DECLINED'?'Decline request':'Withdraw request'
}

export function canPrepareCheckout(history:PurchaseRequestHistory|null,row:PurchaseRequestRow,now=Date.now()){return !!history?.checkoutDraftEnabled&&!history.seller&&row.status==='ACKNOWLEDGED'&&row.stockHold?.status==='HELD'&&Date.parse(row.stockHold.expiresAt)>now&&!row.stockHold.checkoutDraft}

/** The client cannot declare inventory released; only the server can close a hold. */
export function stockHoldLabel(hold:StockHold,now=Date.now()){
 if(hold.status==='RELEASED')return 'Released'
 if(hold.status==='EXPIRED')return 'Expired · released'
 const expiry=Date.parse(hold.expiresAt)
 return !Number.isFinite(expiry)||expiry<=now?'Expiry reached · awaiting server release':'Reserved'
}
export function inventoryHoldFingerprint(history:PurchaseRequestHistory){
 return JSON.stringify(history.requests.filter(r=>r.stockHold).map(r=>[r.id,r.stockHold!.id,r.stockHold!.status] as const).sort((a,b)=>a[0].localeCompare(b[0])))
}

export type CheckoutReview={currency:'GHS';totalMinor:number;unitCount:number;holdValid:boolean;catalogueCurrent:boolean;expiresAt:string|null;methods:('MOBILE_MONEY'|'CARD'|'CASH')[];checkoutEnabled:false;seller:boolean;blockers:string[];allocation?:{platformMinor:number;sellerMinor:number;basisPoints:number}|null;sandboxRecipientVerified?:boolean}
export function checkoutMethodLabel(method:string){return method==='MOBILE_MONEY'?'Mobile money':method==='CARD'?'Card':method==='CASH'?'Cash':'Unavailable'}

export type MarketplaceActivity={requests:(PurchaseRequestRow&{store:{slug:string;name:string}})[];hasMore:boolean;nextCursor?:string|null;role:'buyer'|'seller';checkoutEnabled:false}
export function purchaseTracking(row:PurchaseRequestRow,now=Date.now()){
 if(row.status==='DECLINED'||row.status==='WITHDRAWN')return {step:0,label:requestStatusLabel(row.status),terminal:true}
 if(row.status==='REQUESTED')return {step:1,label:'Awaiting seller confirmation',terminal:false}
 if(row.status!=='ACKNOWLEDGED')return {step:0,label:'Status unavailable',terminal:false}
 const hold=row.stockHold
 if(!hold||hold.status!=='HELD'||!Number.isFinite(Date.parse(hold.expiresAt))||Date.parse(hold.expiresAt)<=now)return {step:2,label:hold?'Reservation no longer active':'Awaiting stock reservation',terminal:false}
 if(hold.checkoutDraft?.status==='PREPARED')return {step:4,label:'Checkout draft prepared · payment pending',terminal:false}
 return {step:3,label:'Stock reserved · review checkout',terminal:false}
}

export type PurchaseRequestDetail={request:PurchaseRequestRow&{store:{slug:string;name:string}};seller:boolean;stockHoldEnabled?:boolean;checkoutDraftEnabled?:boolean;checkoutEnabled:false;paymentCollected:false}

export type RequestDetailAction=RequestDecision|'RESERVE'|'RELEASE'|'PREPARE'
export function requestDetailActions(data:PurchaseRequestDetail,now=Date.now()):RequestDetailAction[]{
 const row=data.request
 if(data.checkoutEnabled!==false||data.paymentCollected!==false||!['REQUESTED','ACKNOWLEDGED'].includes(row.status))return []
 if(row.stockHold?.status==='HELD'){
  const actions:RequestDetailAction[]=['RELEASE']
  if(canPrepareCheckout({requests:[row],seller:data.seller,checkoutDraftEnabled:data.checkoutDraftEnabled,checkoutEnabled:false,inventoryReserved:false},row,now))actions.push('PREPARE')
  return actions
 }
 const actions:RequestDetailAction[]=availableRequestDecisions(data.seller,row.status)
 if(data.stockHoldEnabled===true&&data.seller&&row.status==='ACKNOWLEDGED'&&!row.stockHold)actions.push('RESERVE')
 return actions
}
export function requestDetailActionLabel(action:RequestDetailAction){
 return action==='RESERVE'?'Hold stock for 30 minutes':action==='RELEASE'?'Release stock hold':action==='PREPARE'?'Prepare checkout draft':decisionLabel(action)
}
export function requestDetailActionDescription(action:RequestDetailAction){
 return action==='RESERVE'?'Temporarily reserve the reviewed stock. No confirmed order or payment is created.':action==='RELEASE'?'Release the temporary reservation and close any associated checkout draft. No payment has been collected.':action==='PREPARE'?'Save a review of the reserved basket. No charge, delivery fee or confirmed order is created.':'Update this non-binding request. This does not confirm an order or collect payment.'
}

/** Exact local continuation only; a sign-in never grants request access. */
export function purchaseRequestReturn(value:unknown):string|null{
 return typeof value==='string'&&/^\/purchase-requests(?:\/[A-Za-z0-9_-]{1,100})?$/.test(value)?value:null
}
