type RegistrationContacts = { email: string | null; phone: string | null }

/** Ghana local format or explicit international format; ownership still requires verification. */
export function normalizeIdentityPhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40 || /[^+0-9 ()-]/.test(value)) return null
  let phone = value.replace(/[ ()-]/g, '')
  if (/^0[1-9]\d{8}$/.test(phone)) phone = '+233' + phone.slice(1)
  else if (phone.startsWith('00')) phone = '+' + phone.slice(2)
  else if (/^233[1-9]\d{8}$/.test(phone)) phone = '+' + phone
  if (!/^\+[1-9]\d{8,14}$/.test(phone)) return null
  if (phone.startsWith('+233') && !/^\+233[1-9]\d{8}$/.test(phone)) return null
  return phone
}

export function parseRegistrationContacts(input: { email?: unknown; phone?: unknown }): RegistrationContacts | null {
  const emailInput = input.email
  const phoneInput = input.phone
  if ((emailInput != null && typeof emailInput !== 'string') || (phoneInput != null && typeof phoneInput !== 'string')) return null
  const email = emailInput?.trim().toLowerCase() || null
  if (email && (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return null
  const providedPhone = Boolean(phoneInput?.trim())
  const phone = providedPhone ? normalizeIdentityPhone(phoneInput) : null
  if ((providedPhone && !phone) || (!email && !phone)) return null
  return { email, phone }
}

type MobileIdentityAccount = {
  role: string; status: string; deletedAt: Date | null
  phone: string | null; verifiedIdentityPhone: string | null; phoneVerifiedAt: Date | null
}

export function canUseMobileIdentity(account: MobileIdentityAccount | null, target: string): boolean {
  return Boolean(account && account.role === 'USER' && account.status === 'ACTIVE' && !account.deletedAt &&
    account.phoneVerifiedAt && account.phone === target && account.verifiedIdentityPhone === target)
}

export function canAddSignInContact(account: {role:string;status:string;deletedAt:Date|null;email:string|null;verifiedIdentityPhone:string|null}, channel: 'EMAIL' | 'SMS') {
  return account.role==='USER' && account.status==='ACTIVE' && !account.deletedAt &&
    (channel==='EMAIL' ? !account.email && Boolean(account.verifiedIdentityPhone) : !account.verifiedIdentityPhone && Boolean(account.email))
}

/** Preserve legacy email-only access; a verified mobile owner must verify any email before it can sign in or recover the account. */
type EmailIdentityAccount = {email:string|null;emailVerifiedAt:Date|null;verifiedIdentityPhone:string|null;status:string;deletedAt:Date|null}
export function canUseEmailIdentity(account:EmailIdentityAccount|null):boolean {
  return Boolean(account?.email && account.status==='ACTIVE' && !account.deletedAt &&
    (!account.verifiedIdentityPhone || account.emailVerifiedAt))
}

type VerifiedContact = {emailVerifiedAt:Date|null;phoneVerifiedAt?:Date|null;verifiedIdentityPhone?:string|null;phone?:string|null}
export function hasVerifiedSignInContact(account: VerifiedContact | null | undefined) {
  return Boolean(account && (account.emailVerifiedAt || (account.phoneVerifiedAt && account.verifiedIdentityPhone && account.verifiedIdentityPhone===account.phone)))
}
export const verifiedContactSelect = {emailVerifiedAt:true,phoneVerifiedAt:true,verifiedIdentityPhone:true,phone:true} as const
// The migration's CHECK constraint binds verifiedIdentityPhone to the exact phone.
export const verifiedContactWhere = {OR:[{emailVerifiedAt:{not:null}},{verifiedIdentityPhone:{not:null},phoneVerifiedAt:{not:null}}]}

export function canChangeManagedAccount(actorId:string,target:{id:string;role:string;status:string;deletedAt:Date|null},suspend:boolean) {
  return actorId!==target.id && target.role==='USER' && !target.deletedAt &&
    target.status===(suspend?'ACTIVE':'SUSPENDED')
}
