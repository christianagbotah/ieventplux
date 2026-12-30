import {expect,test} from 'bun:test'
import {isQaFixtureId,isQaFixtureEmail,isQaFinancialRecord,suppressQaExternalDelivery,isReadOnlyQaCatalogueStore} from './qa-fixture-policy'
test('QA namespace is exact and cannot match ordinary customer records',()=>{expect(isQaFixtureId('qa27-user')).toBe(true);expect(isQaFixtureId('real-qa27-user')).toBe(false);expect(isQaFixtureEmail('TEST@QA.IEVENTPLUX.INVALID')).toBe(true);expect(isQaFixtureEmail('test@qa.ieventplux.invalid.example')).toBe(false);expect(isQaFinancialRecord({id:'normal',orgId:'normal',buyerEmail:'person@example.com'})).toBe(false)})
test('buyer or organizer or event identifies synthetic money record',()=>{for(const row of [{id:'qa27-order'},{orgId:'qa27-org'},{eventId:'qa27-event'},{userId:'qa27-user'},{buyerEmail:'test@qa.ieventplux.invalid'}])expect(isQaFinancialRecord(row)).toBe(true)})
test('external delivery blocked but in-app notification allowed',()=>{expect(suppressQaExternalDelivery({channel:'SMS',userId:'qa27-user',target:'synthetic'})).toBe(true);expect(suppressQaExternalDelivery({channel:'EMAIL',orgId:'qa27-org',target:'other@example.com'})).toBe(true);expect(suppressQaExternalDelivery({channel:'EMAIL',target:'demo@qa.ieventplux.invalid'})).toBe(true);expect(suppressQaExternalDelivery({channel:'INAPP',userId:'qa27-user',target:'qa27-user'})).toBe(false);expect(suppressQaExternalDelivery({channel:'EMAIL',target:'ordinary@example.com'})).toBe(false)})

test('legacy staging QA identifiers receive the same money and delivery protection',()=>{
 for(const id of ['qa-ievx-v1-buyer','qa-ievx-v1-org-culture','personal-qa-ievx-v1-public-video']){
  expect(isQaFixtureId(id)).toBe(true)
  expect(isQaFinancialRecord({id})).toBe(true)
  expect(isQaFinancialRecord({orgId:id})).toBe(true)
  expect(isQaFinancialRecord({eventId:id})).toBe(true)
  expect(isQaFinancialRecord({userId:id})).toBe(true)
  for(const channel of ['SMS','EMAIL']){
   expect(suppressQaExternalDelivery({channel,userId:id,target:'ordinary@example.com'})).toBe(true)
   expect(suppressQaExternalDelivery({channel,orgId:id,target:'ordinary@example.com'})).toBe(true)
  }
  expect(suppressQaExternalDelivery({channel:'INAPP',userId:id,target:id})).toBe(false)
 }
 for(const id of ['real-qa-ievx-v1-buyer','qa-ievx-v10-buyer','personal-real-qa-ievx-v1-video','normal'])expect(isQaFixtureId(id)).toBe(false)
})


test('new display-only catalogue stores cannot accept purchase requests and use reserved QA IDs',()=>{
 expect(isReadOnlyQaCatalogueStore('qa-ievx-v1-catalog-v2-store-audio')).toBe(true)
 expect(isQaFixtureId('qa-ievx-v1-catalog-v2-store-audio')).toBe(true)
 for(const id of ['qa27-store-apparel','qa-ievx-v1-catalog-v2-product-audio','real-qa-ievx-v1-catalog-v2-store-audio','ordinary-store',null])expect(isReadOnlyQaCatalogueStore(id)).toBe(false)
})

