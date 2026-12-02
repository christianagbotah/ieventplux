import {expect,test} from 'bun:test'
import {smsBaseUrl,validSmsInput,acceptedSmsId,smsDeliveryState,safeSmsMessageId} from './sms-policy'
test('only clean HTTPS provider base URLs are allowed',()=>{
 expect(smsBaseUrl('https://smsc.hubtel.com')).toBe('https://smsc.hubtel.com')
 for(const url of ['http://smsc.hubtel.com','https://smsc.hubtel.com.evil.invalid','https://evil.invalid','https://user@smsc.hubtel.com','https://smsc.hubtel.com/path','https://smsc.hubtel.com?a=1','https://smsc.hubtel.com#x','https://smsc.hubtel.com:444',' https://smsc.hubtel.com'])expect(()=>smsBaseUrl(url)).toThrow()
})
test('acceptance requires an explicit positive gateway response and one valid identity',()=>{
 expect(acceptedSmsId({ResponseCode:'0000',MessageId:'message-123'})).toBe('message-123')
 expect(acceptedSmsId({submitted:true,messageId:'message-123'})).toBe('message-123')
 for(const data of [{messageId:'m1'},{status:'failed',messageId:'m1'},{status:'success',ResponseCode:'0001',messageId:'m1'},{status:'success',submitted:false,messageId:'m1'},{status:'success',messageId:'../m1'},{status:'success',MessageId:'m1',messageId:'m2'},{status:'success'}])expect(acceptedSmsId(data)).toBeNull()
})
test('delivery cannot be inferred by substring or contradictory states',()=>{
 expect(smsDeliveryState({MessageStatus:'DELIVERED'})).toBe('DELIVERED')
 expect(smsDeliveryState({status:'UNDELIVERED'})).toBe('FAILED')
 expect(smsDeliveryState({status:'NOT_DELIVERED'})).toBe('UNKNOWN')
 expect(smsDeliveryState({status:'SENT'})).toBe('ACCEPTED')
 expect(smsDeliveryState({status:'pending',MessageStatus:'DELIVERED'})).toBe('UNKNOWN')
 expect(smsDeliveryState({})).toBe('UNKNOWN')
})
test('reject invalid recipient, oversized content and path-shaped message IDs',()=>{
 expect(validSmsInput('+233241234567','Test message')).toBe(true)
 expect(validSmsInput('not-a-number','Test')).toBe(false)
 expect(validSmsInput('+233241234567','x'.repeat(1601))).toBe(false)
 expect(safeSmsMessageId('../foo')).toBe(false)
})
