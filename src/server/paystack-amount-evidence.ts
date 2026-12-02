/** Provider amounts are integer minor units. A fee-inclusive gross is not
 * a larger sale; it must be explained by an independently supplied fee.
 * Partial payments and ambiguous surcharges never certify a collection. */
export function validatePaystackAmounts(data:Record<string,unknown>,expectedMinor:number){
 const charged=data.amount,fee=data.fees,requested=data.requested_amount
 const minor=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=100_000_000
 if(!minor(expectedMinor)||expectedMinor===0||!minor(charged)||!minor(fee)||fee>charged)throw new Error('Incomplete provider amount evidence.')
 if(requested!=null&&(!minor(requested)||requested!==expectedMinor))throw new Error('Requested amount mismatch.')
 if(charged===expectedMinor)return {requestedMinor:expectedMinor,chargedMinor:charged,feeMinor:fee,customerFeeMinor:0,netAfterFeeMinor:charged-fee}
 if(requested===expectedMinor&&fee>0&&charged===expectedMinor+fee)return {requestedMinor:expectedMinor,chargedMinor:charged,feeMinor:fee,customerFeeMinor:fee,netAfterFeeMinor:charged-fee}
 throw new Error('Unexplained provider amount difference.')
}

/** A signed notification is only an identity hint, not a collection receipt.
 * Legacy exact-amount notifications can omit fees. A higher charged amount
 * must be explicitly and exactly explained by the requested amount and fee. */
export function validateSandboxNotificationAmount(event:{amountMinor:number;requestedMinor:number|null;feeMinor:number|null},expectedMinor:number){
 if(event.feeMinor===null){
  if(event.amountMinor!==expectedMinor||(event.requestedMinor!==null&&event.requestedMinor!==expectedMinor))throw new Error('Notification amount mismatch.')
  return
 }
 validatePaystackAmounts({amount:event.amountMinor,requested_amount:event.requestedMinor,fees:event.feeMinor},expectedMinor)
}
