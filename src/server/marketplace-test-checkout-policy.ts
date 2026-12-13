/** Explicit operator-scoped test checkout. Disabled unless an exact buyer,
 * purchase request and positive amount ceiling are configured. No live keys. */
import {checkoutDraftEnabled} from './marketplace-checkout-draft-policy'
import {sandboxWebhookConfig} from './paystack-sandbox-ingress'
export function marketplaceTestCheckoutScope(env:Record<string,string|undefined>,buyerId:string,requestId:string){
 if(!checkoutDraftEnabled(env)||env.IEVENTPLUX_MARKETPLACE_CHECKOUT_CERTIFICATION_ENABLED!=='yes'||env.IEVENTPLUX_MARKETPLACE_SANDBOX_INTENT_ENABLED!=='true'||env.IEVENTPLUX_MARKETPLACE_PAYMENT_PLAN_ENABLED!=='true'||!sandboxWebhookConfig(env).enabled)return null
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(buyerId)||!/^[A-Za-z0-9_-]{1,100}$/.test(requestId)||buyerId!==env.IEVENTPLUX_MARKETPLACE_CERTIFICATION_BUYER_ID||requestId!==env.IEVENTPLUX_MARKETPLACE_CERTIFICATION_REQUEST_ID)return null
 const raw=env.IEVENTPLUX_MARKETPLACE_CERTIFICATION_MAX_MINOR
 if(!raw||!/^\d{1,9}$/.test(raw)||Number(raw)<1||Number(raw)>100000000)return null
 return {maxMinor:Number(raw)}
}
export function marketplaceTestCheckoutReady(row:{status:string;holdStatus:string;expiresAt:Date;draftStatus:string;closedAt:Date|null;totalMinor:number;currency:string},maxMinor:number,now=new Date()){
 return row.status==='ACKNOWLEDGED'&&row.holdStatus==='HELD'&&row.expiresAt.getTime()>now.getTime()&&row.draftStatus==='PREPARED'&&row.closedAt===null&&row.currency==='GHS'&&Number.isSafeInteger(row.totalMinor)&&row.totalMinor>0&&row.totalMinor<=maxMinor
}
