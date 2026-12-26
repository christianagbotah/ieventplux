import {expect,test} from 'bun:test'
import {marketplaceTestCheckoutScope,marketplaceTestCheckoutReady} from './marketplace-test-checkout-policy'
import {sandboxCheckoutDisposition} from "./platform-sandbox-checkout-policy"
const env={IEVENTPLUX_MARKETPLACE_STOCK_HOLD_ENABLED:'true',IEVENTPLUX_MARKETPLACE_CHECKOUT_DRAFT_ENABLED:'true',IEVENTPLUX_MARKETPLACE_CHECKOUT_CERTIFICATION_ENABLED:'yes',IEVENTPLUX_MARKETPLACE_SANDBOX_INTENT_ENABLED:'true',IEVENTPLUX_MARKETPLACE_PAYMENT_PLAN_ENABLED:'true',IEVENTPLUX_PAYSTACK_SANDBOX_ENABLED:'yes',MARKETPLACE_PAYSTACK_TEST_SECRET_KEY:'sk_test_fixture',IEVENTPLUX_PAYSTACK_TEST_LEGACY_WEBHOOK:'yes',IEVENTPLUX_MARKETPLACE_CERTIFICATION_BUYER_ID:'buyer',IEVENTPLUX_MARKETPLACE_CERTIFICATION_REQUEST_ID:'request',IEVENTPLUX_MARKETPLACE_CERTIFICATION_MAX_MINOR:'70000'}
test('test checkout requires exact approved scope, test credentials and webhook configuration',()=>{
 expect(marketplaceTestCheckoutScope(env,'buyer','request')).toEqual({maxMinor:70000})
 expect(marketplaceTestCheckoutScope(env,'seller','request')).toBeNull()
 expect(marketplaceTestCheckoutScope(env,'buyer','other')).toBeNull()
 for(const key of Object.keys(env))expect(marketplaceTestCheckoutScope({...env,[key]:undefined},'buyer','request')).toBeNull()
 for(const amount of ['0','-1','1.5','100000001','1e4'])expect(marketplaceTestCheckoutScope({...env,IEVENTPLUX_MARKETPLACE_CERTIFICATION_MAX_MINOR:amount},'buyer','request')).toBeNull()
 expect(marketplaceTestCheckoutScope({...env,MARKETPLACE_PAYSTACK_TEST_SECRET_KEY:'sk_live_fixture'},'buyer','request')).toBeNull()
})
test('initialization requires an active reviewed reservation within the operator limit',()=>{
 const now=new Date('2026-12-13T12:00:00Z'),row={status:'ACKNOWLEDGED',holdStatus:'HELD',expiresAt:new Date(now.getTime()+60000),draftStatus:'PREPARED',closedAt:null,totalMinor:70000,currency:'GHS'}
 expect(marketplaceTestCheckoutReady(row,70000,now)).toBe(true)
 for(const change of [{status:'WITHDRAWN'},{holdStatus:'RELEASED'},{expiresAt:now},{draftStatus:'EXPIRED'},{closedAt:now},{totalMinor:70001},{totalMinor:0},{currency:'USD'}])expect(marketplaceTestCheckoutReady({...row,...change},70000,now)).toBe(false)
})

test('a signed charge makes the existing test link unavailable while independent verification remains available',()=>{
 const pending={checkoutStatus:'REDIRECTED',hasCollectionEvidence:false,providerTransactionId:'43'}
 expect(sandboxCheckoutDisposition(pending)).toEqual({mayInitialize:false,mayVerify:true})
})

test('only a fresh or uncharged redirected test attempt can be opened',()=>{
 for(const checkoutStatus of [null,'REDIRECTED']){
  expect(sandboxCheckoutDisposition({checkoutStatus,hasCollectionEvidence:false,providerTransactionId:null})).toEqual({mayInitialize:true,mayVerify:checkoutStatus!==null})
 }
 for(const checkoutStatus of ['INITIALIZING','UNKNOWN','UNEXPECTED']){
  expect(sandboxCheckoutDisposition({checkoutStatus,hasCollectionEvidence:false,providerTransactionId:null})).toEqual({mayInitialize:false,mayVerify:checkoutStatus!=='UNEXPECTED'})
 }
 expect(sandboxCheckoutDisposition({checkoutStatus:'REDIRECTED',hasCollectionEvidence:true,providerTransactionId:'43'})).toEqual({mayInitialize:false,mayVerify:false})
})
