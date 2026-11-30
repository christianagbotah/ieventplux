import {expect,test} from 'bun:test'
import {canRequestFullRefund,isOpenRefund,refundProgress,isSimulatorPayout,payoutActionFeedback} from './finance-status'
const order={buyer:true,eventEnded:false,status:'PAID',kind:'PAID',totalMinor:100,ticketStatuses:['VALID'],caseStatuses:[]}
test('only currently valid settled full paid orders may show refund request',()=>{
 expect(canRequestFullRefund(order)).toBe(true)
 for(const patch of [{buyer:false},{eventEnded:true},{status:'PARTIALLY_REFUNDED'},{status:'EXCEPTION_REVIEW'},{kind:'FREE'},{totalMinor:0},{ticketStatuses:[]},{ticketStatuses:['CHECKED_IN']},{caseStatuses:['REQUESTED']},{caseStatuses:['APPROVED']},{caseStatuses:['MANUAL_TRACKED']},{caseStatuses:['PROCESSED']}])expect(canRequestFullRefund({...order,...patch})).toBe(false)
 expect(canRequestFullRefund({...order,caseStatuses:['REJECTED']})).toBe(true)
})
test('manual cases stay open and approval does not claim transfer',()=>{
 expect(isOpenRefund('MANUAL_TRACKED')).toBe(true)
 expect(isOpenRefund('REJECTED')).toBe(false)
 expect(refundProgress('APPROVED').detail).toContain('before money')
 expect(refundProgress('MANUAL_TRACKED').detail).toContain('does not mean money has been returned')
})
test('only exact simulator reference is recognized and no false payout success',()=>{
 expect(isSimulatorPayout('id','SIM-id')).toBe(true)
 expect(isSimulatorPayout('id','SIM-other')).toBe(false)
 expect(isSimulatorPayout('id',null)).toBe(false)
 expect(payoutActionFeedback('submit',{submitted:false,error:'blocked'}).title).toBe('Payout not dispatched')
 expect(payoutActionFeedback('approve',{approved:true}).description).toContain('No transfer')
 expect(payoutActionFeedback('submit',{submitted:true}).description).toContain('does not prove settlement')
 expect(payoutActionFeedback('paid',{paid:true}).description).toContain('No real funds moved')
 expect(payoutActionFeedback('fail',{}).title).toBe('Payout status requires review')
})
