/**
 * DEV-SEED-ONLY KYC API privacy regression.
 * Exercises actual HTTP permissions and synthetic ID-like pixels; never use
 * real identity records, no production writes, no payment provider calls.
 */
import sharp from 'sharp'
import { db } from '../src/lib/db'
import { deleteKycFile, privateDocumentPath } from '../src/server/kyc-storage'
import { access } from 'node:fs/promises'

if (process.env.NODE_ENV === 'production') throw new Error('Refusing KYC regression against production.')
const base = (process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '')
const password = 'Dev@12345'
function check(condition: unknown, message: string) {
  if (!condition) throw new Error('KYC REGRESSION FAILED: ' + message)
  console.log('PASS ' + message)
}
async function login(email: string): Promise<string> {
  // CI runs other authenticated privacy suites first. Respect the real shared
  // login limiter and its Retry-After instead of weakening production policy.
  for (let attempt = 0; attempt < 3; attempt++) {
    let response:Response
    try {
      response=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password}),keepalive:false})
    } catch(error) {
      // A seeded login may be retried after a transient transport disconnect.
      // Never retry denied authentication or any KYC mutation.
      const code=(error as {code?:string;cause?:{code?:string}})?.code??(error as {cause?:{code?:string}})?.cause?.code
      if(attempt===2||!['ECONNRESET','EPIPE','UND_ERR_SOCKET'].includes(code??''))throw error
      console.log('CI login transport disconnected; retrying bounded authentication.')
      await Bun.sleep(1000*(attempt+1))
      continue
    }
    if (response.status === 429) {
      const retry = Number(response.headers.get('retry-after') || '60')
      if (attempt === 2 || !Number.isFinite(retry)) throw new Error('Dev-seed login rate limit did not clear.')
      console.log('CI login limiter reached; respecting retry-after window.')
      await Bun.sleep(Math.min(75, Math.max(1, retry + 1)) * 1000)
      continue
    }
    check(response.status === 200, 'seeded login for ' + email)
    const cookie = response.headers.getSetCookie?.()[0] ?? response.headers.get('set-cookie') ?? ''
    check(cookie.startsWith('ievx_session='), 'signed session cookie')
    return cookie.split(';')[0]
  }
  throw new Error('Login retry exhausted.')
}
async function call(method: string, url: string, cookie?: string, body?: BodyInit) {
  return fetch(base + url, { method, headers: cookie ? { Cookie: cookie } : {}, body })
}
async function postJson(url: string, cookie: string, data: object) {
  return fetch(base + url, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
}
async function main() {
  const org = await db.organization.findUniqueOrThrow({ where: { slug: 'accra-events-co' } })
  const chapel = await db.organization.findUniqueOrThrow({ where: { slug: 'lightworld-chapel' } })
  const original = await db.organizerVerification.findUniqueOrThrow({ where: { orgId: org.id } })
  // Sequential logins avoid synchronized retries across the same IP limiter.
  // Each role still must authenticate and satisfy its independent HTTP checks.
  const owner=await login('accra@eventco.dev')
  const member=await login('media@lightworld.dev')
  const unrelated=await login('pastor@lightworld.dev')
  const support=await login('support@ieventplux.dev')
  const finance=await login('finance@ieventplux.dev')
  const admin=await login('admin@ieventplux.dev')
  let documentId: string | null = null
  try {
    check((await call('GET', '/orgs/' + org.id + '/kyc')).status === 401, 'anonymous users cannot list KYC')
    check((await call('GET', '/orgs/' + org.id + '/kyc', unrelated)).status === 403, 'unrelated organizer cannot list KYC')
    check((await call('GET', '/orgs/' + org.id + '/kyc', support)).status === 403, 'platform support cannot see KYC')
    check((await call('GET', '/orgs/' + chapel.id + '/kyc', member)).status === 403, 'event manager member cannot see KYC')
    check((await call('GET', '/orgs/' + org.id + '/kyc', finance)).status === 200, 'finance reviewer may view organization KYC')
    check((await call('GET', '/orgs/' + org.id + '/kyc', owner)).status === 200, 'organization owner may view own KYC')
    const statusResponse = await call('GET', '/orgs/' + chapel.id + '/verification', member)
    const status = await statusResponse.json()
    check(statusResponse.status === 200 && status.verification && !('evidence' in status.verification) && !('notes' in status.verification), 'non-admin member receives verification status but no private evidence or notes')
    check((await postJson('/orgs/' + chapel.id + '/verification-submit', member, { evidence: 'unauthorized override' })).status === 403, 'member cannot submit verification notes')
    check((await postJson('/orgs/' + chapel.id + '/verification-submit', unrelated, { evidence: 'override approved' })).status === 409, 'approved organization cannot be reset to pending')
    check((await postJson('/admin/orgs/' + org.id + '/verify', admin, { decision: 'APPROVE' })).status === 400, 'approval without reviewer attestation is rejected')
    check((await postJson('/admin/orgs/' + org.id + '/verify', admin, { decision: 'REJECT', notes: 'bad' })).status === 400, 'rejection requires actionable explanation')
    const adminResponse = await call('GET', '/admin/orgs', admin)
    const adminData = await adminResponse.json()
    const adminOrg = adminData.items?.find((item: { id: string }) => item.id === org.id)
    check(adminResponse.status === 200 && adminOrg?.verification && !('evidence' in adminOrg.verification), 'admin org list omits raw KYC evidence')
    const supportResponse = await call('GET', '/admin/orgs', support)
    const supportData = await supportResponse.json()
    const supportOrg = supportData.items?.find((item: { id: string }) => item.id === org.id)
    check(supportResponse.status === 200 && !('evidenceCount' in (supportOrg?.verification ?? {})), 'support role does not receive KYC counts')

    const image = await sharp({ create: { width: 420, height: 300, channels: 3, background: '#999999' } }).png().toBuffer()
    const upload = new FormData()
    upload.append('kind', 'GOVERNMENT_ID')
    upload.append('side', 'FRONT')
    upload.append('consent', 'yes')
    upload.append('file', new File([Uint8Array.from(image)], 'synthetic-test-identity.png', { type: 'image/png' }))
    const stored = await call('POST', '/orgs/' + org.id + '/kyc', owner, upload)
    const storedPayload = await stored.json()
    check(stored.status === 201 && Boolean(storedPayload.document?.id), 'owner can upload synthetic encrypted test image')
    documentId = storedPayload.document.id
    const documentUrl = '/orgs/' + org.id + '/kyc/' + documentId
    check((await call('GET', documentUrl)).status === 401, 'document download denies anonymous access')
    check((await call('GET', documentUrl, member)).status === 403, 'document download denies other team roles')
    check((await call('GET', documentUrl, support)).status === 403, 'document download denies support')
    const pdf = await call('GET', documentUrl, finance)
    check(pdf.status === 200 && pdf.headers.get('content-disposition')?.startsWith('attachment') && pdf.headers.get('cache-control')?.includes('no-store'), 'finance reviewer download is attachment-only and not cached')
    check((await call('GET', documentUrl + '?preview=1')).status === 401, 'anonymous inline preview is denied')
    check((await call('GET', documentUrl + '?preview=1', member)).status === 403, 'ordinary staff cannot inline preview private ID')
    check((await call('GET', documentUrl + '?preview=1', support)).status === 403, 'support role cannot inline preview private ID')
    const preview = await call('GET', documentUrl + '?preview=1', finance)
    check(preview.status === 200 && preview.headers.get('content-disposition')?.startsWith('inline') && preview.headers.get('cache-control')?.includes('no-store') && preview.headers.get('x-frame-options') === 'SAMEORIGIN', 'finance reviewer may preview privately inline with strict no-store same-origin headers')
    const uploadedList = await (await call('GET', '/orgs/' + org.id + '/kyc', owner)).json()
    check(uploadedList.documents.some((document: { id: string; side?: string }) => document.id === documentId && document.side === 'FRONT'), 'owner sees front-side document metadata')
    check((await postJson('/admin/orgs/' + org.id + '/verify', admin, { decision: 'APPROVE', reviewerAttested: true })).status === 400, 'attestation alone cannot approve missing selfie and business registration')
    const deleted = await call('DELETE', documentUrl, owner)
    check(deleted.status === 200, 'owner can revoke incorrect identity upload before approval')
    check((await call('GET', documentUrl, owner)).status === 404, 'revoked document is no longer downloadable')
    let stillPresent = true
    try { await access(privateDocumentPath(org.id, documentId!)) } catch { stillPresent = false }
    check(!stillPresent, 'encrypted test blob removed from active storage')
    documentId = null
  } finally {
    if (documentId) await deleteKycFile(org.id, documentId)
    // Restore the seed row exactly, irrespective of any test failures.
    await db.organizerVerification.update({ where: { orgId: org.id }, data: { evidence: original.evidence, status: original.status, notes: original.notes, submittedAt: original.submittedAt, reviewerId: original.reviewerId, decidedAt: original.decidedAt } })
    await db.organization.update({ where: { id: org.id }, data: { status: org.status, verifiedAt: org.verifiedAt } })
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => db.$disconnect())
