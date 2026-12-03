import {timingSafeEqual} from 'node:crypto'
/** Server-owned approval snapshot; never supplied by a checkout client.
 * Keyed full destination identity is an additional check, not proof of settlement. */
export type RecipientReview={kind:'STORE'|'ORGANIZATION';id:string;code:string;destination:'BANK'|'MOMO';bankName:string;maskedAccount:string;recipientFingerprint:string;reviewedBy:string;reviewedAt:string;requestedBy:string;updatedAt:string}
export function assertFreshRecipientReview(approved:RecipientReview,observed:{bankName:string;maskedAccount:string;recipientFingerprint:string},fresh:RecipientReview|null){
 if(!/^[a-f0-9]{64}$/.test(approved.recipientFingerprint??''))throw new Error('Independent recipient re-review required.')
 if(!approved.bankName||!approved.maskedAccount||!approved.reviewedBy||!approved.requestedBy||approved.reviewedBy===approved.requestedBy||!Number.isFinite(Date.parse(approved.reviewedAt))||!Number.isFinite(Date.parse(approved.updatedAt)))throw new Error('Incomplete independent recipient approval.')
 if(!fresh||Object.keys(approved).some(k=>approved[k as keyof RecipientReview]!==fresh[k as keyof RecipientReview]))throw new Error('Recipient approval changed during verification.')
 if(observed.bankName!==approved.bankName||observed.maskedAccount!==approved.maskedAccount||!/^[a-f0-9]{64}$/.test(observed.recipientFingerprint??'')||!timingSafeEqual(Buffer.from(approved.recipientFingerprint,'hex'),Buffer.from(observed.recipientFingerprint,'hex')))throw new Error('Provider destination changed; independent review required.')
}
