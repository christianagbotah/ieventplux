import {test,expect} from 'bun:test'
import {creatorReviewLabel,canSubmitCreatorClip,type CreatorReview} from './creator-review'
const state:CreatorReview={enabled:true,maxBytes:25*1024*1024,maxPending:5,events:[{id:'e',title:'Event',status:'PUBLISHED',visibility:'PUBLIC'}],clips:[],counts:{total:70,pending:4,ready:60}}
test('full queue counts rather than recent list decide intake eligibility',()=>{
 expect(canSubmitCreatorClip(state,'e',true,true,false)).toBe(true)
 expect(canSubmitCreatorClip({...state,counts:{...state.counts,pending:5}},'e',true,true,false)).toBe(false)
 expect(canSubmitCreatorClip({...state,enabled:false},'e',true,true,false)).toBe(false)
 expect(canSubmitCreatorClip(state,'other',true,true,false)).toBe(false)
 expect(canSubmitCreatorClip(state,'e',false,true,false)).toBe(false)
 expect(canSubmitCreatorClip(state,'e',true,false,false)).toBe(false)
 expect(canSubmitCreatorClip(state,'e',true,true,true)).toBe(false)
 expect(canSubmitCreatorClip(null,'e',true,true,false)).toBe(false)
})
test('review labels never promise publication',()=>{
 expect(creatorReviewLabel('PROCESSING')).toBe('Pending review')
 expect(creatorReviewLabel('READY')).toBe('Ready media')
 expect(creatorReviewLabel('REJECTED')).toBe('Rejected')
 expect(creatorReviewLabel('UNKNOWN')).toBe('Status unavailable')
})
