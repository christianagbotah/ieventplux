import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRegistrationContacts, normalizeIdentityPhone } from './identity-contact.ts'

test('email alone, mobile alone and both are distinct registration modes', () => {
  assert.deepEqual(parseRegistrationContacts({email:' Person@Example.com '}), {email:'person@example.com',phone:null})
  assert.deepEqual(parseRegistrationContacts({phone:'024 000 0012'}), {email:null,phone:'+233240000012'})
  assert.deepEqual(parseRegistrationContacts({email:'person@example.com',phone:'024-000-0012'}), {email:'person@example.com',phone:'+233240000012'})
})

test('reject missing contact or a malformed supplied contact instead of silently dropping it', () => {
  for (const input of [{}, {email:' '}, {email:'bad',phone:'0240000012'}, {email:'person@example.com',phone:'hello'}, {email:['person@example.com']}, {phone:240000012}]) {
    assert.equal(parseRegistrationContacts(input), null)
  }
})

test('equivalent Ghana numbers get the same account key without guessing other countries', () => {
  for (const input of ['0240000012','+233 24 000 0012','00233 (24) 000-0012','233240000012']) assert.equal(normalizeIdentityPhone(input), '+233240000012')
  assert.equal(normalizeIdentityPhone('+234 803 000 0012'), '+2348030000012')
  for (const input of ['8030000012','+2330240000012','+2332400','+233240000012 x1','0240000012\n','024.000.0012','+++233240000012']) {
    assert.equal(normalizeIdentityPhone(input), null)
  }
})

test('a mobile sign-in or recovery matches only the current verified identity of an active member', async () => {
  const {canUseMobileIdentity} = await import('./identity-contact.ts')
  const active = {role:'USER',status:'ACTIVE',deletedAt:null,phone:'+233240000012',verifiedIdentityPhone:'+233240000012',phoneVerifiedAt:new Date()}
  assert.equal(canUseMobileIdentity(active,'+233240000012'), true)
  for (const patch of [{verifiedIdentityPhone:null},{phoneVerifiedAt:null},{phone:'+233240000013'},{status:'SUSPENDED'},{deletedAt:new Date()},{role:'SUPER_ADMIN'}]) {
    assert.equal(canUseMobileIdentity({...active,...patch},'+233240000012'), false)
  }
})

test('account linking cannot replace a current sign-in contact or use a privileged account', async () => {
  const {canAddSignInContact} = await import('./identity-contact.ts')
  const member={status:'ACTIVE',role:'USER',deletedAt:null,email:null,verifiedIdentityPhone:'+233240000012'}
  assert.equal(canAddSignInContact(member,'EMAIL'),true)
  assert.equal(canAddSignInContact(member,'SMS'),false)
  assert.equal(canAddSignInContact({...member,email:'member@example.invalid',verifiedIdentityPhone:null},'SMS'),true)
  assert.equal(canAddSignInContact({...member,email:'member@example.invalid'},'EMAIL'),false)
  assert.equal(canAddSignInContact({...member,role:'SUPER_ADMIN'},'EMAIL'),false)
  assert.equal(canAddSignInContact({...member,status:'SUSPENDED'},'EMAIL'),false)
})

test('service verification accepts proven mobile identity but not a legacy unbound phone', async () => {
  const {hasVerifiedSignInContact} = await import('./identity-contact.ts')
  const now=new Date()
  assert.equal(hasVerifiedSignInContact({emailVerifiedAt:now}),true)
  assert.equal(hasVerifiedSignInContact({emailVerifiedAt:null,phoneVerifiedAt:now,verifiedIdentityPhone:'+233240000012',phone:'+233240000012'}),true)
  assert.equal(hasVerifiedSignInContact({emailVerifiedAt:null,phoneVerifiedAt:now,verifiedIdentityPhone:null,phone:'+233240000012'}),false)
  assert.equal(hasVerifiedSignInContact({emailVerifiedAt:null,phoneVerifiedAt:now,verifiedIdentityPhone:'+233240000012',phone:'+233240000013'}),false)
})

test('user administration transitions only ordinary, non-deleted member accounts and never the signed-in admin', async () => {
  const {canChangeManagedAccount} = await import('./identity-contact.ts')
  const member={id:'member',role:'USER',status:'ACTIVE',deletedAt:null}
  assert.equal(canChangeManagedAccount('admin',member,true),true)
  assert.equal(canChangeManagedAccount('admin',{...member,status:'SUSPENDED'},false),true)
  assert.equal(canChangeManagedAccount('admin',{...member,role:'SUPPORT'},true),false)
  assert.equal(canChangeManagedAccount('member',member,true),false)
  assert.equal(canChangeManagedAccount('admin',{...member,status:'DELETED'},false),false)
  assert.equal(canChangeManagedAccount('admin',{...member,deletedAt:new Date()},true),false)
})

test('email is actionable for legacy users, but a mobile-backed account requires verified email', async () => {
  const {canUseEmailIdentity}=await import('./identity-contact.ts')
  const legacy={email:'legacy@example.invalid',status:'ACTIVE',deletedAt:null,emailVerifiedAt:null,verifiedIdentityPhone:null}
  assert.equal(canUseEmailIdentity(legacy),true)
  assert.equal(canUseEmailIdentity({...legacy,verifiedIdentityPhone:'+233240000012'}),false)
  assert.equal(canUseEmailIdentity({...legacy,verifiedIdentityPhone:'+233240000012',emailVerifiedAt:new Date()}),true)
  assert.equal(canUseEmailIdentity({...legacy,email:null}),false)
  assert.equal(canUseEmailIdentity({...legacy,status:'SUSPENDED'}),false)
  assert.equal(canUseEmailIdentity({...legacy,deletedAt:new Date()}),false)
  assert.equal(canUseEmailIdentity(null),false)
})

test('member status changes require the initiating administrator identity on the client and server', async () => {
  const {readFileSync}=await import('node:fs')
  const admin=readFileSync(new URL('../app/api/v1/admin/[...sections]/route.ts',import.meta.url),'utf8')
  const actor=readFileSync(new URL('../portal/views/AdminConsole.tsx',import.meta.url),'utf8')
  const branch=admin.split("root === 'users' && id && op === 'suspend'")[1]?.split("root === 'ops'")[0]??''
  assert.ok(branch.indexOf('body.expectedUserId!==user.id')>=0)
  assert.ok(branch.indexOf('body.expectedUserId!==user.id')<branch.indexOf('db.$transaction'))
  assert.match(actor,/if\(!decision\|\|usePortal\.getState\(\)\.user\?\.id!==owner\)return/)
  assert.match(actor,/\/suspend',\{suspend,expectedUserId:owner\}/)
})
