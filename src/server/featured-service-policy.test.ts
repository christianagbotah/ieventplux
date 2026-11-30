import {test,expect} from 'bun:test'
import {featureDecision,featuredProvider,type FeatureCandidate} from './featured-service-policy'
const now=new Date('2026-11-30T10:00:00Z')
const candidate:FeatureCandidate={category:'PHOTOGRAPHY',country:'GH',reviewStatus:'APPROVED',published:true,jurisdictionApproved:true,credentialValidUntil:null,availabilityState:'OFFLINE',availableUntil:null,lastConfirmedAt:null,featuredUntil:null,owner:{status:'ACTIVE',emailVerifiedAt:now,deletedAt:null}}
const request={action:'FEATURE',days:7,reason:'Independent editorial review'}
test('bounded free editorial promotion excludes ineligible providers',()=>{
 const d=featureDecision(candidate,request,now)
 expect(d.featuredUntil?.toISOString()).toBe('2026-12-07T10:00:00.000Z')
 expect(featuredProvider({...candidate,...d},now)).toBe(true)
 expect(featuredProvider({...candidate,...d},new Date('2026-12-07T10:00:00Z'))).toBe(false)
 for(const p of [{published:false},{reviewStatus:'PENDING'},{category:'TAXI',credentialValidUntil:new Date('2027-01-01')},{jurisdictionApproved:false},{owner:{...candidate.owner,status:'SUSPENDED'}},{owner:{...candidate.owner,emailVerifiedAt:null}}])expect(()=>featureDecision({...candidate,...p},request,now)).toThrow()
 for(const r of [{...request,days:15},{...request,days:0},{...request,priceMinor:1},{...request,reason:'short'}])expect(()=>featureDecision(candidate,r,now)).toThrow()
 expect(featureDecision(candidate,{action:'REMOVE',reason:'Editorial removal requested'},now).featuredUntil).toBeNull()
})
