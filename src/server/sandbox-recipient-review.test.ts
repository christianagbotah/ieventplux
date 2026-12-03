import {expect,test} from 'bun:test'
import {assertFreshRecipientReview,type RecipientReview} from './sandbox-recipient-review'
const review:RecipientReview={kind:'STORE',id:'store1',code:'ACCT_test123',destination:'BANK',bankName:'Test Bank',maskedAccount:'•••• 7890',recipientFingerprint:'a'.repeat(64),reviewedBy:'finance1',requestedBy:'owner1',reviewedAt:'2026-12-02T00:00:00Z',updatedAt:'2026-12-02T00:00:00Z'}
const observed={bankName:review.bankName,maskedAccount:review.maskedAccount,recipientFingerprint:review.recipientFingerprint}
test('unchanged independent approval and fresh observed destination match',()=>expect(()=>assertFreshRecipientReview(review,observed,{...review})).not.toThrow())
test('changes in approved recipient, destination or reviewer block checkout',()=>{
 for(const patch of [{code:'ACCT_other'},{id:'other'},{destination:'MOMO' as const},{updatedAt:'2026-12-02T01:00:00Z'},{requestedBy:'new-owner'},{reviewedBy:'other'},{bankName:'New Bank'},{maskedAccount:'•••• 1234'}])expect(()=>assertFreshRecipientReview(review,observed,{...review,...patch})).toThrow()
 expect(()=>assertFreshRecipientReview(review,observed,null)).toThrow()
})
test('provider mismatch and missing independence fail closed',()=>{
 for(const patch of [{bankName:'New Bank'},{maskedAccount:'•••• 1234'}])expect(()=>assertFreshRecipientReview(review,{...observed,...patch},review)).toThrow()
 for(const patch of [{reviewedBy:'owner1'},{reviewedAt:'bad'},{reviewedBy:''},{maskedAccount:''}])expect(()=>assertFreshRecipientReview({...review,...patch},observed,{...review,...patch})).toThrow()
})

test('same last four digits are insufficient; missing or changed keyed identity requires independent review',()=>{
 for(const fingerprint of ['', 'b'.repeat(64),'bad'])expect(()=>assertFreshRecipientReview(review,{...observed,recipientFingerprint:fingerprint},review)).toThrow()
 expect(()=>assertFreshRecipientReview({...review,recipientFingerprint:''},observed,review)).toThrow()
 expect(()=>assertFreshRecipientReview(review,observed,{...review,recipientFingerprint:'b'.repeat(64)})).toThrow()
})
