export function isOpenRefund(status:string){
 return ['REQUESTED','APPROVED','MANUAL_TRACKED'].includes(status)
}
export function canRequestFullRefund(input:{
 buyer:boolean;eventEnded:boolean;status:string;kind:string;totalMinor:number;
 ticketStatuses:string[];caseStatuses:string[]
}){
 return input.buyer&&!input.eventEnded&&input.status==='PAID'&&input.kind==='PAID'
  &&Number.isSafeInteger(input.totalMinor)&&input.totalMinor>0
  &&input.ticketStatuses.length>0&&input.ticketStatuses.every(s=>s==='VALID')
  &&!input.caseStatuses.some(s=>isOpenRefund(s)||s==='PROCESSED')
}
export function refundProgress(status:string){
 switch(status){
  case 'APPROVED': return {title:'Refund approved — awaiting finance',detail:'Your refund request was approved. Finance must process and verify the provider refund before money or ticket changes are confirmed.'}
  case 'MANUAL_TRACKED': return {title:'Awaiting provider refund evidence',detail:'Finance must confirm the provider refund. This status alone does not mean money has been returned or tickets reversed.'}
  case 'REQUESTED': return {title:'Refund review in progress',detail:'Your request is awaiting a decision. Approval is not a payment.'}
  default:return {title:'Refund status',detail:'Review the case for its recorded outcome.'}
 }
}
export function isSimulatorPayout(id:string,ref?:string|null){return Boolean(id&&ref==='SIM-'+id)}
export function payoutActionFeedback(op:string,result:{submitted?:boolean;approved?:boolean;paid?:boolean;failed?:boolean;error?:string}){
 if(result.error||result.submitted===false)return {title:'Payout not dispatched',description:'No transfer was submitted. Review the provider and settlement requirements.',variant:'destructive' as const}
 if(op==='approve'&&result.approved===true)return {title:'Payout approved',description:'Approval recorded. No transfer has been made.'}
 if(op==='submit'&&result.submitted===true)return {title:'Payout submission recorded',description:'Check the recorded provider outcome. Submission does not prove settlement.'}
 if(op==='paid'&&result.paid===true)return {title:'Simulator outcome recorded',description:'The simulated payout completed. No real funds moved.'}
 if(op==='fail'&&result.failed===true)return {title:'Simulator failure recorded',description:'The simulated transfer failed. Review the reversal and balance.'}
 return {title:'Payout status requires review',description:'Confirm the recorded outcome before reporting a transfer or ledger change.'}
}
