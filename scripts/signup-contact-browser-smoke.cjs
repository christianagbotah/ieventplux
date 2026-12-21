/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS browser harness. */
const assert = require('node:assert/strict')
const { chromium } = require(process.env.IEVX_PLAYWRIGHT_MODULE || 'playwright')

const base = new URL(process.env.IEVX_SIGNUP_SMOKE_BASE || 'http://127.0.0.1:3000')
assert(['127.0.0.1', 'localhost'].includes(base.hostname), 'Signup browser smoke requires a loopback-only app')
const email = 'sample@example.test'
const phone = '+233240000000'
const secondPhone = '+233250000000'
const fakeCode = '123456'

async function main() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.IEVX_CHROMIUM_BINARY ? { executablePath: process.env.IEVX_CHROMIUM_BINARY } : {}),
  })
  try {
    for (const signupCapability of [false, 'offline', true]) {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 } })
      let smsCount = 0
      let requests = []
      let releaseFirst
      let firstRequestSeen
      let firstResponseFinished
      const pendingResponse = new Promise(resolve => { releaseFirst = resolve })
      const firstRequest = new Promise(resolve => { firstRequestSeen = resolve })
      const firstResponse = new Promise(resolve => { firstResponseFinished = resolve })
      await page.route('**/api/v1/**', async route => {
        const request = route.request()
        const pathname = new URL(request.url()).pathname
        if (pathname.endsWith('/signup-options')) {
          if (signupCapability === 'offline') return route.abort()
          return route.fulfill({ json: { mobileSignup: signupCapability } })
        }
        if (pathname.endsWith('/phone-signup-code')) {
          smsCount += 1
          assert([phone, secondPhone].includes(request.postDataJSON().phone))
          if (smsCount === 1) {
            firstRequestSeen()
            await pendingResponse
            await route.fulfill({ json: { ok: true } })
            firstResponseFinished()
            return
          }
          return route.fulfill({ json: { ok: true } })
        }
        if (pathname.endsWith('/auth/register')) {
          requests.push(request.postDataJSON())
          return route.fulfill({ status: 400, json: { error: { message: 'Mock signup ended without creating an account.' } } })
        }
        return route.fulfill({ json: pathname.endsWith('/auth/me') ? { user: null, memberships: [] } : {} })
      })
      await page.goto(new URL('/#/register', base).href, { waitUntil: 'domcontentloaded' })
      await page.getByRole('heading', { name: 'Create your account' }).waitFor()
      const select = name => page.getByText(name, { exact: true })
      const emailChoice = page.getByRole('radio', { name: 'Email only', exact: true })
      const phoneChoice = page.getByRole('radio', { name: 'Phone only', exact: true })
      const bothChoice = page.getByRole('radio', { name: 'Both', exact: true })
      const emailField = page.getByLabel('Email address', { exact: true })
      const phoneField = page.getByLabel('Phone number', { exact: true })
      const smsCode = page.getByLabel('SMS verification code', { exact: true })
      const submit = page.getByRole('button', { name: 'Create account', exact: true })
      const sendCode = () => page.getByRole('button', { name: 'Send SMS verification code', exact: true }).click()
      const waitForPost = endpoint => page.waitForResponse(response =>
        response.url().endsWith(endpoint) && response.request().method() === 'POST')
      const submitAndWait = async () => {
        await Promise.all([waitForPost('/auth/register'), submit.click()])
        await page.locator('#auth-form-error').waitFor()
      }

      assert(await emailChoice.isChecked(), 'Email only must be selected by default')
      assert.equal(await phoneField.count(), 0)
      await page.getByLabel('Full name').fill('Synthetic Tester')
      await page.getByLabel('Password', { exact: true }).fill('Synthetic-Password-1')
      if (signupCapability !== true) {
        await page.getByText('Phone signup is unavailable', { exact: false }).waitFor()
        assert(await phoneChoice.isDisabled())
        assert(await bothChoice.isDisabled())
        await emailField.fill(email)
        await submitAndWait()
        assert.equal(smsCount, 0)
        assert.deepEqual(requests.map(({ email, phone, phoneCode, marketingSms }) => ({ email, phone, phoneCode, marketingSms })),
          [{ email, phone: undefined, phoneCode: undefined, marketingSms: undefined }])
        console.log('PASS email-only fallback when SMS capability is', signupCapability)
        await page.close()
        continue
      }
      await page.waitForFunction(() => !document.querySelector('input[value="phone"]').disabled)
      assert(!(await bothChoice.isDisabled()))
      await emailField.fill(email)
      await select('Phone only').click()
      assert(await phoneChoice.isChecked())
      assert.equal(await emailField.count(), 0)
      await phoneField.fill(phone)
      await Promise.all([firstRequest, sendCode()])
      await select('Both').click()
      assert(await bothChoice.isChecked())
      releaseFirst()
      await firstResponse
      assert.equal(await smsCode.count(), 0)
      await emailField.fill(email)
      await Promise.all([waitForPost('/auth/phone-signup-code'), sendCode()])
      await smsCode.fill(fakeCode)
      await phoneField.fill(secondPhone)
      assert.equal(await smsCode.count(), 0)
      await submit.click()
      await page.getByText('Request an SMS verification code and enter all six digits.').first().waitFor()
      assert.equal(requests.length, 0)
      await Promise.all([waitForPost('/auth/phone-signup-code'), sendCode()])
      await smsCode.fill(fakeCode)
      await submitAndWait()
      await select('Phone only').click()
      assert.equal(await emailField.count(), 0)
      assert.equal(await smsCode.count(), 0)
      await Promise.all([waitForPost('/auth/phone-signup-code'), sendCode()])
      await smsCode.fill(fakeCode)
      await submitAndWait()
      assert.deepEqual(requests.map(({ email, phone, phoneCode, marketingSms }) => ({ email, phone, phoneCode, marketingSms })), [
        { email, phone: secondPhone, phoneCode: fakeCode, marketingSms: false },
        { email: undefined, phone: secondPhone, phoneCode: fakeCode, marketingSms: false },
      ])
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert(overflow <= 2, 'Signup view overflows a narrow viewport')
      console.log('PASS all signup modes, matched SMS proof and stale response invalidation')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
