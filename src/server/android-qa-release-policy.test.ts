import { readFileSync } from 'node:fs'
import { expect, test } from 'bun:test'
import { latestAndroidQaRelease, readAndroidQaReleasePages } from './android-qa-release-policy'

function item(tag: string, date = '2026-11-23T22:52:45.000Z') {
  return {
    draft: false, prerelease: true, tag_name: tag, published_at: date,
    body: 'Internal Android QA release.',
    assets: [{ name: 'app-release.apk', size: 134348052,
      browser_download_url: 'https://github.com/christianagbotah/ieventplux/releases/download/' + tag + '/app-release.apk' }],
  }
}
test('selects newest verified QA release by publication time', () => {
  const r = latestAndroidQaRelease([
    item('android-qa-614f3b2'),
    item('android-qa-8a7d5c3', '2026-11-24T12:00:00Z'),
  ])
  expect(r?.revision).toBe('8a7d5c3')
  expect(r?.sizeBytes).toBe(134348052)
})
test('returns null for unverified, unpublished, or draft releases', () => {
  expect(latestAndroidQaRelease(null)).toBeNull()
  expect(latestAndroidQaRelease([{ ...item('android-qa-614f3b2'), draft: true }])).toBeNull()
  expect(latestAndroidQaRelease([{ ...item('android-qa-614f3b2'), prerelease: false }])).toBeNull()
  expect(latestAndroidQaRelease([{ ...item('android-qa-test') }])).toBeNull()
})
test('never trusts cross-repository or unapproved download links', () => {
  const r = item('android-qa-614f3b2')
  r.assets[0].browser_download_url = 'https://evil.invalid/app-release.apk'
  expect(latestAndroidQaRelease([r])).toBeNull()
  r.assets[0].browser_download_url = 'https://github.com/other/repo/releases/download/android-qa-614f3b2/app-release.apk'
  expect(latestAndroidQaRelease([r])).toBeNull()
})
test('does not advertise missing or unusually small APK assets', () => {
  const r = item('android-qa-614f3b2')
  r.assets[0].size = 500
  expect(latestAndroidQaRelease([r])).toBeNull()
})

test('newest publication is not hidden by creation-order or runtime candidates',async()=>{
 const newest=item('android-qa-0024cf4','2026-11-30T11:10:59Z')
 const older=item('android-qa-2566fa1','2026-11-30T10:59:43Z')
 const noise=Array.from({length:99},(_,i)=>({tag_name:'runtime-candidate-'+i,draft:false,prerelease:true}))
 const seen:number[]=[]
 const result=await readAndroidQaReleasePages(async page=>{seen.push(page);return page===1?{items:[older,...noise],hasNext:true}:{items:[newest],hasNext:false}})
 expect(seen).toEqual([1,2])
 expect(result?.revision).toBe('0024cf4')
})
test('incomplete pagination fails closed instead of advertising an older build',async()=>{
 let calls=0
 try{await readAndroidQaReleasePages(async()=>{calls++;return {items:[item('android-qa-2566fa1')],hasNext:true}});throw new Error('unexpected success')}
 catch(e){expect((e as Error).message).toBe('Release index exceeds supported scan limit')}
 expect(calls).toBe(5)
})


test('only an explicit revision-pinned manual request can publish a public Android APK', () => {
  const apk = readFileSync(new URL('../../.github/workflows/android-debug-apk.yml', import.meta.url), 'utf8')
  const auto = readFileSync(new URL('../../.github/workflows/android-qa-auto-after-ci.yml', import.meta.url), 'utf8')
  expect(apk).toMatch(/publish_public_qa:\r?\n[\s\S]*?type: boolean\r?\n[ \t]+default: false/)
  const publish = apk.split('  publish-qa-release:')[1]
  const condition = publish.split('\n').find(line => line.trimStart().startsWith('if:')) ?? ''
  expect(condition).toContain("github.event_name == 'workflow_dispatch'")
  expect(condition).toContain("github.ref == 'refs/heads/main'")
  expect(condition).toContain('inputs.publish_public_qa == true')
  expect(condition).toContain("inputs.tested_sha != ''")
  expect(condition).toContain('!inputs.diagnostics_only')
  expect(condition).toContain('inputs.standalone_qa')
  expect(condition).toContain("needs.android-install-test.result == 'success'")
  expect(auto).toContain('-f publish_public_qa=false')
  expect(auto).not.toContain('-f publish_public_qa=true')
})

test('main APK validation filters exact successful push CI locally after fetching by SHA', () => {
  const apk = readFileSync(new URL('../../.github/workflows/android-debug-apk.yml', import.meta.url), 'utf8')
  const validation = apk.split('      - name: Validate pinned source and successful main CI')[1].split('      - name:')[0]
  expect(validation).toContain('runs?head_sha=$sha&per_page=100')
  expect(validation).toContain('--paginate --slurp')
  expect(validation).toContain('.head_sha == $sha')
  expect(validation).toContain('.head_branch == "main"')
  expect(validation).toContain('.event == "push"')
  expect(validation).toContain('.status == "completed"')
  expect(validation).toContain('.conclusion == "success"')
  expect(validation).toContain('test "$count" -gt 0')
  expect(validation).not.toContain('-f status=success')
})
