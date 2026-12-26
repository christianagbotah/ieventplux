/**
 * A signed notification binds the provider transaction before independent
 * verification. Do not offer any existing checkout link once it is bound.
 * The binding alone never certifies collection, allocation or settlement.
 */
export function sandboxCheckoutDisposition(attempt: {
 checkoutStatus: string | null
 hasCollectionEvidence: boolean
 providerTransactionId: string | null
}) {
 const {checkoutStatus,hasCollectionEvidence,providerTransactionId}=attempt
 return {
  mayInitialize:!hasCollectionEvidence&&providerTransactionId===null&&(checkoutStatus===null||checkoutStatus==='REDIRECTED'),
  mayVerify:!hasCollectionEvidence&&checkoutStatus!==null&&['INITIALIZING','REDIRECTED','UNKNOWN'].includes(checkoutStatus),
 }
}
