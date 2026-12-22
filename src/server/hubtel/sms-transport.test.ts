import {expect,test} from 'bun:test'
import {sendHubtelSms,observeHubtelSms} from './sms-transport'
import {smsTransportConfigValid} from './sms-policy'
const cfg={base:'https://smsc.hubtel.com',clientId:'fixture-client',clientSecret:'fixture-secret',senderId:'QA'}
const to='+233241234567'
function response(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}})}
test('invalid identity, URL or message never reaches transport',async()=>{
 let calls=0
 const f=(async(_url:string,_init:RequestInit)=>{calls++;return response({status:0,messageId:'id1'})}) as unknown as typeof fetch
 for(const patch of [{clientId:'a:b'},{clientSecret:'a\nb'},{senderId:'\x00QA'},{base:'https://evil.invalid'},{senderId:' '}]){expect(smsTransportConfigValid({...cfg,...patch})).toBe(false);expect((await sendHubtelSms({...cfg,...patch},to,'hello',f)).ok).toBe(false)}
 expect((await sendHubtelSms(cfg,'wrong','hello',f)).ok).toBe(false)
 expect((await observeHubtelSms(cfg,'../id',f)).ok).toBe(false)
 expect(calls).toBe(0)
})
test('explicit acceptance only; no credential redirect or retry',async()=>{
 let calls=0
 const f=(async(url:string,init:RequestInit)=>{
  calls++;expect(url).toBe('https://smsc.hubtel.com/v1/messages/send');expect(init.redirect).toBe('error');expect(init.cache).toBe('no-store');expect(init.method).toBe('POST');expect(JSON.parse(init.body as string)).toEqual({From:'QA',To:[to],Content:'hello',RegisteredDelivery:true});return response({ResponseCode:'0000',MessageId:'id1'})
 }) as unknown as typeof fetch
 expect(await sendHubtelSms(cfg,to,'hello',f)).toEqual({ok:true,provider:'HUBTEL',messageId:'id1'});expect(calls).toBe(1)
 for(const body of [{messageId:'id1'},{status:'failed',messageId:'id1'},{status:0,messageId:'../id1'}]){
  const fetcher=(async(_url:string,_init:RequestInit)=>response(body)) as unknown as typeof fetch
  expect((await sendHubtelSms(cfg,to,'hello',fetcher)).ok).toBe(false)
 }
 const rejected=(async(_url:string,_init:RequestInit)=>{throw new Error('synthetic-secret-must-not-leak')}) as unknown as typeof fetch
 expect(JSON.stringify(await sendHubtelSms(cfg,to,'hello',rejected))).not.toContain('synthetic-secret')
})
test('delivery must bind exact provider message identity and state',async()=>{
 for(const [body,state] of [[{MessageId:'id1',MessageStatus:'DELIVERED'},'DELIVERED'],[{MessageId:'id2',MessageStatus:'DELIVERED'},'UNKNOWN'],[{MessageStatus:'DELIVERED'},'UNKNOWN'],[{MessageId:'id1',messageId:'id2',MessageStatus:'DELIVERED'},'UNKNOWN'],[{MessageId:'id1',MessageStatus:'SENT'},'ACCEPTED'],[{MessageId:'id1',MessageStatus:'UNDELIVERED'},'FAILED']] as const){
  const f=(async(url:string,init:RequestInit)=>{expect(url).toBe('https://smsc.hubtel.com/v1/messages/id1');expect(init.redirect).toBe('error');expect(init.method).toBe('GET');return response(body)}) as unknown as typeof fetch
  expect((await observeHubtelSms(cfg,'id1',f)).state).toBe(state)
 }
})

test('Hubtel business SMS sends exactly one scalar international recipient', async () => {
 const business = {...cfg, base:'https://sms.hubtel.com'}
 let calls = 0
 const fetcher = (async (url:string, init:RequestInit) => {
  calls++
  expect(url).toBe('https://sms.hubtel.com/v1/messages/send')
  expect(init.method).toBe('POST')
  expect(init.redirect).toBe('error')
  expect(JSON.parse(init.body as string)).toEqual({From:'QA',To:'233241234567',Content:'hello'})
  return response({status:0,messageId:'business-id'})
 }) as unknown as typeof fetch
 expect(await sendHubtelSms(business,to,'hello',fetcher)).toEqual({ok:true,provider:'HUBTEL',messageId:'business-id'})
 expect(calls).toBe(1)
})
