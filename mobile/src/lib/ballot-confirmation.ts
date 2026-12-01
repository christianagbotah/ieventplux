/** Match the server acknowledgement to the ballot the user actually approved. */
export function ballotConfirmed(result:{accepted?:unknown;competitionId?:unknown;categoryId?:unknown;nomineeId?:unknown},choice:{competitionId:string;categoryId:string;nomineeId:string}){
 return result.accepted===true&&result.competitionId===choice.competitionId&&result.categoryId===choice.categoryId&&result.nomineeId===choice.nomineeId
}
