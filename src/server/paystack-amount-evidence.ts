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
