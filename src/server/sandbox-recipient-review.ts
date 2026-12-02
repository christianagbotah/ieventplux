/** Server-owned approval snapshot; never supplied by a checkout client.
 * Masked data is a change detector, not full proof of destination ownership. */
export type RecipientReview={kind:'STORE'|'ORGANIZATION';id:string;code:string;destination:'BANK'|'MOMO';bankName:string;maskedAccount:string;reviewedBy:string;reviewedAt:string;requestedBy:string;updatedAt:string}
export function assertFreshRecipientReview(approved:RecipientReview,observed:{bankName:string;maskedAccount:string},fresh:RecipientReview|null){
 if(!approved.bankName||!approved.maskedAccount||!approved.reviewedBy||!approved.requestedBy||approved.reviewedBy===approved.requestedBy||!Number.isFinite(Date.parse(approved.reviewedAt))||!Number.isFinite(Date.parse(approved.updatedAt)))throw new Error('Incomplete independent recipient approval.')
 if(!fresh||Object.keys(approved).some(k=>approved[k as keyof RecipientReview]!==fresh[k as keyof RecipientReview]))throw new Error('Recipient approval changed during verification.')
 if(observed.bankName!==approved.bankName||observed.maskedAccount!==approved.maskedAccount)throw new Error('Provider destination changed; independent review required.')
}
