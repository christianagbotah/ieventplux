import {expect,test} from 'bun:test'
import {marketplaceFinanceScope,marketplaceObservationAction,marketplaceObservationReference,verifiedMarketplaceAmounts} from './marketplace-finance-observation-policy'
const env={IEVENTPLUX_MARKETPLACE_FINANCE_OBSERVATION_ENABLED:'yes',IEVENTPLUX_MARKETPLACE_CERTIFICATION_BUYER_ID:'buyer',IEVENTPLUX_MARKETPLACE_CERTIFICATION_REQUEST_ID:'request'}
test('historical inspection has a separate exact scope, independent of current holds',()=>{
 expect(marketplaceFinanceScope(env)).toEqual({requestId:'request',buyerId:'buyer'})
 for(const key of Object.keys(env))expect(marketplaceFinanceScope({...env,[key]:undefined})).toBeNull()
 expect(marketplaceFinanceScope({...env,IEVENTPLUX_MARKETPLACE_CERTIFICATION_REQUEST_ID:'../request'})).toBeNull()
})
test('only read observations of exact test references and safe numeric IDs are permitted',()=>{
 const reference=marketplaceObservationReference('fixture')
 const action={action:'OBSERVE_SETTLEMENT',expectedUserId:'finance',confirmTestOnly:true,observationId:'123',expectedReference:reference}
 expect(marketplaceObservationAction(action,'finance')).toEqual({action:'OBSERVE_SETTLEMENT',observationId:'123',reference})
 for(const patch of [{action:'REFUND'},{action:'INITIALIZE'},{confirmTestOnly:false},{expectedUserId:'other'},{expectedReference:'PLAN-MARKET-fixture'},{observationId:'../123'},{observationId:'9007199254740993'},{amount:1}])expect(()=>marketplaceObservationAction({...action,...patch},'finance')).toThrow()
})
test('missing, changed or fee-inconsistent collection amounts never pass',()=>{
 const receipt={amountMinor:100,chargedMinor:102,feeMinor:2,customerFeeMinor:2}
 expect(verifiedMarketplaceAmounts(receipt,100)).toBe(true)
 for(const patch of [{amountMinor:101},{chargedMinor:null},{feeMinor:null},{customerFeeMinor:1},{chargedMinor:101}])expect(verifiedMarketplaceAmounts({...receipt,...patch},100)).toBe(false)
})
