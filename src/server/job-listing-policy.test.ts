import {expect,test} from 'bun:test'
import {parseJobListing,jobReviewTransition,jobPublicWhere} from './job-listing-policy'
const now=new Date('2026-11-30T00:00:00.000Z'),closesAt='2026-12-15T00:00:00.000Z'
const sample={orgId:'example',title:'Event coordinator',description:'Coordinate venue operations and event schedules.',city:'Accra',employmentType:'FULL_TIME',applicationInstructions:'Contact the verified employer for application instructions.',closesAt}
test('only permitted publication fields and bounded UTC deadlines are accepted',()=>{
 expect(parseJobListing(sample,now).country).toBe('GH')
 for(const patch of [{status:'PUBLISHED'},{ownerId:'other'},{publishedAt:closesAt},{country:'NG'},{employmentType:'UNKNOWN'},{closesAt:'2026-11-01T00:00:00.000Z'},{closesAt:'2027-05-01T00:00:00.000Z'},{closesAt:'2026-12-32T00:00:00.000Z'}])expect(()=>parseJobListing({...sample,...patch},now)).toThrow()
})
test('only pending, unexpired listings may be approved and reviewed listings may be removed',()=>{
 expect(jobReviewTransition('PENDING','APPROVE','Employer details reviewed',new Date(closesAt),now).status).toBe('PUBLISHED')
 expect(jobReviewTransition('PUBLISHED','REJECT','Listing no longer eligible',new Date(closesAt),now).status).toBe('REJECTED')
 for(const state of ['WITHDRAWN','REJECTED','PUBLISHED'])expect(()=>jobReviewTransition(state,'APPROVE','Employer details reviewed',new Date(closesAt),now)).toThrow()
 expect(()=>jobReviewTransition('PENDING','APPROVE','Employer details reviewed',now,now)).toThrow()
 expect(jobPublicWhere(now)).toMatchObject({status:'PUBLISHED',closesAt:{gt:now},org:{status:'ACTIVE',deletedAt:null,verifiedAt:{not:null},owner:{status:'ACTIVE',deletedAt:null}}})
})
