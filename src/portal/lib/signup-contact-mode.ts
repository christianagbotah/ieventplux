export type SignupContactMode = 'email' | 'phone' | 'both'

type SignupFormContacts = { email: string; phone: string; marketingSms: boolean }
type SignupPhoneProof = { forPhone: string; code: string }

export function signupContactFields(mode: SignupContactMode, mobileSignup: boolean) {
  if (mode === 'email') return { email: true, phone: false }
  if (!mobileSignup) return null
  return { email: mode === 'both', phone: true }
}

export function signupContacts(mode: SignupContactMode, mobileSignup: boolean, form: SignupFormContacts, proof: SignupPhoneProof) {
  const fields = signupContactFields(mode, mobileSignup)
  if (!fields) throw new Error('Mobile signup is unavailable. Select Email only instead.')
  const email = form.email.trim()
  const phone = form.phone.trim()
  const code = proof.code.trim()
  if (fields.email && !email) throw new Error('Enter your email address.')
  if (!fields.phone) return { email }
  if (!phone) throw new Error('Enter your phone number.')
  if (proof.forPhone !== phone || !/^\d{6}$/.test(code)) {
    throw new Error('Request an SMS verification code and enter all six digits.')
  }
  return {
    ...(fields.email ? { email } : {}),
    phone,
    phoneCode: code,
    marketingSms: form.marketingSms,
  }
}
