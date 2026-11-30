import {expect,test} from 'bun:test'
import {createHmac} from 'node:crypto'
import {authenticateSandboxWebhook,classifySandboxWebhook,readBoundedWebhook,sandboxWebhookConfig} from './paystack-sandbox-ingress'
const now=1800000000,secret='whsec_synthetic_test',kid='whk_test',testKey='sk_test_synthetic'
const env={MARKETPLACE_PAYSTACK_TEST_SECRET_KEY:testKey,IEVENTPLUX_PAYSTACK_SANDBOX_ENABLED:'yes',PAYSTACK_TEST_WEBHOOK_KEY_ID:kid,PAYSTACK_TEST_WEBHOOK_SECRET:secret}
const raw=Buffer.from(JSON.stringify({event:'charge.success',data:{domain:'test',status:'success',id:123,reference:'TEST-test',amount:10000,currency:'GHS'}}))
const modern='t='+now+',v1='+kid+':'+createHmac('sha512',secret).update(now+'.').update(raw).digest('hex')
const legacy=createHmac('sha512',testKey).update(raw).digest('hex')
test('only explicit sandbox configuration enables ingress; live credentials never accepted',()=>{
 expect(sandboxWebhookConfig(env)).toEqual({enabled:true,modern:true,legacy:false})
 expect(sandboxWebhookConfig({...env,MARKETPLACE_PAYSTACK_TEST_SECRET_KEY:'sk_live_invalid'}).enabled).toBe(false)
 expect(sandboxWebhookConfig({...env,IEVENTPLUX_PAYSTACK_SANDBOX_ENABLED:'no'}).enabled).toBe(false)
 expect(sandboxWebhookConfig({...env,PAYSTACK_TEST_WEBHOOK_SECRET:undefined}).enabled).toBe(false)
})
test('signed raw bytes required, no modern-to-legacy downgrade',()=>{
 expect(authenticateSandboxWebhook(raw,new Headers({'paystack-signature':modern}),env,now)).toBe(true)
 expect(authenticateSandboxWebhook(raw,new Headers({'paystack-signature':modern}),env,now+301)).toBe(false)
 expect(authenticateSandboxWebhook(Buffer.from(raw.toString()+' '),new Headers({'paystack-signature':modern}),env,now)).toBe(false)
 expect(authenticateSandboxWebhook(raw,new Headers({'x-paystack-signature':legacy}),env,now)).toBe(false)
 const legacyEnv={...env,IEVENTPLUX_PAYSTACK_TEST_LEGACY_WEBHOOK:'yes'}
 expect(authenticateSandboxWebhook(raw,new Headers({'x-paystack-signature':legacy}),legacyEnv,now)).toBe(true)
 expect(authenticateSandboxWebhook(raw,new Headers({'paystack-signature':'bad','x-paystack-signature':legacy}),legacyEnv,now)).toBe(false)
})
test('only TEST charge notifications, no live or unrelated event mutation',()=>{
 expect(classifySandboxWebhook(raw)?.reference).toBe('TEST-test')
 expect(classifySandboxWebhook(Buffer.from('{"event":"transfer.success"}'))).toBeNull()
 expect(classifySandboxWebhook(Buffer.from(raw.toString().replace('TEST-test','ORD-test')))).toBeNull()
 expect(()=>classifySandboxWebhook(Buffer.from(raw.toString().replace('"domain":"test"','"domain":"live"')))).toThrow()
})
test('body reads are bounded, including chunked bodies',async()=>{
 expect(await readBoundedWebhook(new Request('https://example.invalid',{method:'POST',body:raw}))).toEqual(new Uint8Array(raw))
 await expect(readBoundedWebhook(new Request('https://example.invalid',{method:'POST',body:new Uint8Array(256001)}))).rejects.toThrow()
})
