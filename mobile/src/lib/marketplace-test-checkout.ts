export type TestCheckoutStatus={available:true;environment:'test';state:'READY'|'TEST_CHECKOUT_READY'|'RECONCILIATION_REQUIRED'|'HOLD_UNAVAILABLE'|'COLLECTION_VERIFIED';totalMinor:number;currency:'GHS';canInitialize:boolean;canVerify:boolean;allocation:'REVIEW_REQUIRED'|null;fulfillmentEnabled:false}
export function testCheckoutStatus(raw:unknown):TestCheckoutStatus|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const r=raw as Partial<TestCheckoutStatus>
 if(r.available!==true||r.environment!=='test'||r.currency!=='GHS'||r.fulfillmentEnabled!==false||typeof r.totalMinor!=='number'||!Number.isSafeInteger(r.totalMinor)||r.totalMinor<1||r.totalMinor>100000000||typeof r.canInitialize!=='boolean'||typeof r.canVerify!=='boolean'||!['READY','TEST_CHECKOUT_READY','RECONCILIATION_REQUIRED','HOLD_UNAVAILABLE','COLLECTION_VERIFIED'].includes(r.state??''))return null
 if(r.state==='COLLECTION_VERIFIED'?(r.canInitialize||r.canVerify||r.allocation!=='REVIEW_REQUIRED'):r.allocation!==null)return null
 if(r.canInitialize&&!['READY','TEST_CHECKOUT_READY'].includes(r.state??''))return null
 if(r.canVerify&&!['TEST_CHECKOUT_READY','RECONCILIATION_REQUIRED'].includes(r.state??''))return null
 return r as TestCheckoutStatus
}
export function testCheckoutUrl(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 const r=raw as {environment?:unknown;fulfillmentEnabled?:unknown;checkoutUrl?:unknown}
 if(r.environment!=='test'||r.fulfillmentEnabled!==false||typeof r.checkoutUrl!=='string'||r.checkoutUrl.length>2048)return null
 try{const u=new URL(r.checkoutUrl);return u.protocol==='https:'&&u.host==='checkout.paystack.com'&&!u.username&&!u.password&&!u.hash&&u.pathname!=='/'?u.toString():null}catch{return null}
}
export function testCheckoutVerified(raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false
 const r=raw as Record<string,unknown>
 return r.environment==='test'&&r.collection==='SANDBOX_CONFIRMED'&&r.allocation==='REVIEW_REQUIRED'&&r.fulfillmentEnabled===false
}
export function testCheckoutLabel(state:TestCheckoutStatus['state']){
 switch(state){
 case 'READY':return 'Ready for test checkout'
 case 'TEST_CHECKOUT_READY':return 'Test checkout initialized'
 case 'RECONCILIATION_REQUIRED':return 'Independent verification required'
 case 'HOLD_UNAVAILABLE':return 'Reservation unavailable'
 case 'COLLECTION_VERIFIED':return 'Test collection verified · settlement not certified'
 }
}
