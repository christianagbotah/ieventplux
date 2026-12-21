import { describe, expect, test } from 'bun:test'
import { signupContactFields, signupContacts, type SignupContactMode } from './signup-contact-mode'

const form = { email: ' user@example.test ', phone: ' +233240000000 ', marketingSms: true }
const proof = { forPhone: '+233240000000', code: ' 123456 ' }

describe('web signup contact selection', () => {
  test('email only keeps the public signup path and omits stale phone data', () => {
    expect(signupContactFields('email', false)).toEqual({ email: true, phone: false })
    expect(signupContacts('email', false, form, proof)).toEqual({ email: 'user@example.test' })
    expect(signupContacts('email', true, form, proof)).toEqual({ email: 'user@example.test' })
  })

  test('phone-bearing modes fail closed when verification is unavailable', () => {
    for (const mode of ['phone', 'both'] as const satisfies SignupContactMode[]) {
      expect(signupContactFields(mode, false)).toBeNull()
      expect(() => signupContacts(mode, false, form, proof)).toThrow('Mobile signup is unavailable')
    }
  })

  test('phone only sends no retained email; both requires and sends both contacts', () => {
    expect(signupContactFields('phone', true)).toEqual({ email: false, phone: true })
    expect(signupContactFields('both', true)).toEqual({ email: true, phone: true })
    const mobile = { phone: '+233240000000', phoneCode: '123456', marketingSms: true }
    expect(signupContacts('phone', true, form, proof)).toEqual(mobile)
    expect(signupContacts('both', true, form, proof)).toEqual({ email: 'user@example.test', ...mobile })
    expect(() => signupContacts('both', true, { ...form, email: ' ' }, proof)).toThrow('Enter your email address')
    expect(() => signupContacts('phone', true, { ...form, phone: ' ' }, proof)).toThrow('Enter your phone number')
  })

  test('a code for another phone, a cleared proof, or non-six-digit proof blocks submit', () => {
    for (const invalid of [{ ...proof, forPhone: '+233250000000' }, { forPhone: '', code: '' }, { ...proof, code: 'a23456' }]) {
      expect(() => signupContacts('phone', true, form, invalid)).toThrow('Request an SMS verification code')
    }
  })
})
