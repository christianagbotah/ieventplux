/** A Paystack transaction may use a multi-split independently of a single
 * subaccount. No group split is part of our direct test checkout plan.
 * Treat unexpected or malformed group-split evidence as unresolved, never
 * as a confirmed platform-direct collection or matching settlement. */
export function assertNoDirectSplitEvidence(row:Record<string,unknown>){
 const split=row.split
 if(split!=null&&(typeof split!=='object'||Array.isArray(split)||Object.keys(split).length!==0))throw new Error('Unexpected direct transaction split evidence.')
 if(row.split_code!=null&&row.split_code!=='')throw new Error('Unexpected direct transaction split code.')
}
