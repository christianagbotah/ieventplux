'use client'

import { useEffect, useRef, useState } from 'react'
import { Church, Ticket, ShieldCheck, Loader2, Eye, EyeOff, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FieldLabel, FieldHelp } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { api, ApiClientError } from '../api'
import { navigate, useRoute } from '../router'
import { usePortal, isPlatformStaff } from '../store'
import { humanize } from '../format'
import {purchaseRequestReturn} from '../lib/marketplace-requests'
import {ticketClaimReturn} from '../../../mobile/src/lib/ticket-transfer-link'
import {useShopCart,countCart,copyGuestCartToAccount} from '../lib/shop-cart'
import { signupContactFields, signupContacts, type SignupContactMode } from '../lib/signup-contact-mode'

const signupModes = [
  { value: 'email', label: 'Email only' },
  { value: 'phone', label: 'Phone only' },
  { value: 'both', label: 'Both' },
] as const


export default function AuthView({ mode }: { mode: 'signin' | 'register' }) {
  return <AuthForm key={mode} mode={mode} />
}

function AuthForm({ mode }: { mode: 'signin' | 'register' }) {
  const { toast } = useToast()
  const route = useRoute()
  const proposedReturn = route.query.get('continue') ?? ''
  const inviteReturn = /^\/invite\/[A-Za-z0-9_-]{6,32}(?:\?meeting=[A-Za-z0-9_-]{8,64})?$/.test(proposedReturn)
    ? proposedReturn : null
  const personalReturn=/^\/personal-meetings(?:\/personal-[0-9a-f-]{36}|\?invite=[A-Za-z0-9_-]{43})?$/.test(proposedReturn)?proposedReturn:null
  const claimReturn=ticketClaimReturn(proposedReturn)
  const requestReturn=purchaseRequestReturn(proposedReturn)
  const verifyReturn = proposedReturn === '/verify-email'
  const cartReturn = proposedReturn === '/cart'
  const guestCount=countCart(useShopCart('guest'))
  const [copyGuest,setCopyGuest]=useState(false)
  const authDestination = (view: 'signin' | 'register') =>
    '/' + view + (inviteReturn || personalReturn || claimReturn || requestReturn || verifyReturn || cartReturn ? '?continue=' + encodeURIComponent(inviteReturn || personalReturn || claimReturn || requestReturn || (cartReturn?'/cart':'/verify-email')) : '')
  const { setUser, setMemberships } = usePortal()
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [resetBusy, setResetBusy] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [resetCode, setResetCode] = useState('')
  const [resetCodeSent, setResetCodeSent] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [form, setForm] = useState({ email: '', password: '', displayName: '', phone: '', marketingSms: false })

  const [mobileSignup, setMobileSignup] = useState<boolean | null>(null)
  const [signupMode, setSignupMode] = useState<SignupContactMode>('email')
  const [phoneCode, setPhoneCode] = useState('')
  const [phoneCodeFor, setPhoneCodeFor] = useState('')
  const [sendingPhone, setSendingPhone] = useState(false)
  const [phoneNotice, setPhoneNotice] = useState('')
  const phoneRequestVersion = useRef(0)
  const phoneSignupEnabled = mobileSignup === true
  const registerFields = signupContactFields(signupMode, phoneSignupEnabled)
  const showEmail = mode === 'signin' || registerFields?.email === true
  const showPhone = mode === 'register' && registerFields?.phone === true

  useEffect(() => {
    if (mode !== 'register') return
    let active = true
    api.get<{ mobileSignup: boolean }>('/auth/signup-options')
      .then((options) => { if (active) setMobileSignup(options.mobileSignup === true) })
      .catch(() => { if (active) setMobileSignup(false) })
    return () => { active = false; phoneRequestVersion.current += 1 }
  }, [mode])

  const clearPhoneProof = () => {
    phoneRequestVersion.current += 1
    setPhoneCodeFor('')
    setPhoneCode('')
    setPhoneNotice('')
    setSendingPhone(false)
  }

  const changeSignupMode = (next: SignupContactMode) => {
    if (busy || next === signupMode || !signupContactFields(next, phoneSignupEnabled)) return
    setSignupMode(next)
    setFormError(null)
    clearPhoneProof()
    if (next === 'email') setForm((current) => ({ ...current, phone: '', marketingSms: false }))
    if (next === 'phone') setForm((current) => ({ ...current, email: '' }))
  }

  const requestPhoneCode = async () => {
    const phone = form.phone.trim()
    if (!showPhone || !phone || sendingPhone || busy) return
    const version = ++phoneRequestVersion.current
    setSendingPhone(true)
    setFormError(null)
    setPhoneCodeFor('')
    setPhoneCode('')
    setPhoneNotice('')
    try {
      const result = await api.post<{ devVerificationCode?: string }>('/auth/phone-signup-code', { phone })
      if (version !== phoneRequestVersion.current) return
      setPhoneCodeFor(phone)
      setPhoneNotice(result.devVerificationCode
        ? 'Development test code: ' + result.devVerificationCode
        : 'If this number can be registered, a code will arrive by SMS.')
    } catch (err) {
      if (version === phoneRequestVersion.current) setFormError(err instanceof Error ? err.message : 'Could not request a mobile code.')
    } finally {
      if (version === phoneRequestVersion.current) setSendingPhone(false)
    }
  }

  // R21: one-click demo personas — every seeded account shares the dev-only seed
  // password (prisma/seed.ts DEV_PASSWORD); chips fill the form AND submit, so a
  // single tap signs straight into that persona's post-login destination (staff
  // roles land in the admin console via finishAuth, everyone else on Discover).
  const DEV_DEMO_PASSWORD = 'Dev@12345'
  const DEMO_ACCOUNTS = [
    { email: 'admin@ieventplux.dev', label: 'Super Admin' },
    { email: 'finance@ieventplux.dev', label: 'Finance Admin' },
    { email: 'moderator@ieventplux.dev', label: 'Moderator' },
    { email: 'support@ieventplux.dev', label: 'Support' },
    { email: 'pastor@lightworld.dev', label: 'Organizer' },
    { email: 'ama@example.dev', label: 'Attendee' },
  ]

  const doSignIn = async (email: string, password: string) => {
    await api.post('/auth/login', { identifier:email, email, password })
    await finishAuth()
  }

  const quickSignIn = async (account: { email: string; label: string }) => {
    if (busy) return
    setBusy(true)
    setForm((f) => ({ ...f, email: account.email, password: DEV_DEMO_PASSWORD }))
    try {
      await doSignIn(account.email, DEV_DEMO_PASSWORD)
    } catch (err) {
      toast({ title: 'Demo sign-in failed', description: err instanceof ApiClientError ? err.message : 'Please try again.', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const finishAuth = async () => {
    const me = await api.get<{ user: Parameters<typeof setUser>[0]; memberships: Parameters<typeof setMemberships>[0] }>('/auth/me')
    if (!me.user) throw new Error('Your credentials were accepted, but the sign-in session could not be verified. Please try signing in again.')
    setUser(me.user)
    setMemberships(me.memberships ?? [])
    if(cartReturn&&copyGuest)copyGuestCartToAccount(me.user.id)
    if (inviteReturn) {
      toast({ title: 'Signed in — continue to your invitation' })
      navigate(inviteReturn)
      return
    }
    if(personalReturn){navigate(personalReturn);return}
    if(requestReturn){navigate(mode==='register'&&Boolean(me.user.email)&&!me.user.emailVerifiedAt?'/verify-email?returnTo='+encodeURIComponent(requestReturn):requestReturn);return}
    if(claimReturn){navigate(mode==='register'&&Boolean(me.user.email)&&!me.user.emailVerifiedAt?'/verify-email?returnTo='+encodeURIComponent(claimReturn):claimReturn);return}
    if(cartReturn&&mode==='signin'){navigate('/cart');return}
    if ((verifyReturn || mode === 'register') && me.user.email && !me.user.emailVerifiedAt) {
      navigate('/verify-email')
      return
    }
    // R20: platform staff (SUPPORT / MODERATOR / FINANCE_ADMIN / SUPER_ADMIN) sign in through
    // this same form — the session backend hands back their staff role, so we route them
    // straight into the admin console instead of the consumer landing page.
    if (isPlatformStaff(me.user)) {
      toast({
        title: `Welcome back, ${me.user.displayName.split(' ')[0]}`,
        description: `${humanize(me.user.role)} signed in — opening the platform admin console.`,
      })
      navigate('/admin')
      return
    }
    toast({ title: mode === 'signin' ? 'Welcome back' : `Welcome to iEventPlux, ${me.user.displayName.split(' ')[0]}!` })
    navigate('/')
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setFormError(null)
    try {
      if (mode === 'signin') {
        await doSignIn(form.email, form.password)
      } else {
        const contacts = signupContacts(signupMode, phoneSignupEnabled, form, { forPhone: phoneCodeFor, code: phoneCode })
        const result = await api.post<{ devVerificationCode: string | null; verificationEmailAvailable?: boolean }>('/auth/register', {
          ...contacts,
          password: form.password,
          displayName: form.displayName,
        })
        // Account creation succeeded. A failed follow-up session check must not be
        // reported as a failed registration (otherwise people create duplicates).
        try {
          await finishAuth()
        } catch {
          const message = 'Your account was created, but automatic sign-in did not finish. Please use Sign in with the email or mobile number and the password you just registered.'
          setFormError(message)
          toast({ title: 'Account created — sign in to continue', description: message, variant: 'destructive' })
          return
        }
        if (result.devVerificationCode) {
          toast({ title: 'Account created', description: `DEV verification code: ${result.devVerificationCode}` })
        } else if (contacts.email && result.verificationEmailAvailable === false) {
          toast({
            title: 'Account created — email verification is pending',
            description: 'Email verification is not yet configured on this platform. You can sign in, but verification emails cannot be delivered until an administrator enables email sending.',
          })
        }
      }
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message
        : err instanceof Error ? err.message : 'We could not complete your request. Please try again.'
      setFormError(message)
      toast({ title: mode === 'signin' ? 'Could not sign in' : 'Could not create account', description: message, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const requestReset = async () => {
    if (resetBusy) return
    setResetBusy(true)
    setResetError(null)
    try {
      const res = await api.post<{ devResetCode: string | null }>('/auth/password-reset', { identifier: resetEmail, email: resetEmail })
      setResetCodeSent(res.devResetCode ?? 'sent')
      toast({ description: res.devResetCode ? `DEV: reset code is ${res.devResetCode}` : 'If that account exists, a reset code has been sent.' })
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not request a password reset. Check your connection and try again.'
      setResetError(message)
      toast({ title: 'Password reset unavailable', description: message, variant: 'destructive' })
    } finally {
      setResetBusy(false)
    }
  }

  const confirmReset = async () => {
    if (resetBusy) return
    setResetBusy(true)
    setResetError(null)
    try {
      await api.post('/auth/password-reset-confirm', { identifier: resetEmail, email: resetEmail, code: resetCode, password: newPassword })
      toast({ title: 'Password updated', description: 'Sign in with your new password.' })
      setResetOpen(false)
      navigate('/signin')
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Could not update your password. Check your connection and try again.'
      setResetError(message)
      toast({ title: 'Password could not be updated', description: message, variant: 'destructive' })
    } finally {
      setResetBusy(false)
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-3 px-3 py-3 md:grid-cols-2 md:items-center md:gap-6 md:px-5 md:py-6">
      {/* Aurora welcome banner */}
      <div className="efx-aurora-bg iefx-stage hidden md:block md:col-span-2" style={{ padding: 'clamp(1rem, 2vw, 1.5rem)' }}>
        <div className="efx-aurora-bg__content">
          <span className="efx-aurora-bg__kicker">Welcome to iEventPlux</span>
          <p className="efx-aurora-bg__title">{mode === 'signin' ? 'Good to see you again' : 'Your next gathering starts here'}</p>
          <p className="efx-aurora-bg__meta">Discover events, pay with mobile money and keep every QR ticket in your pocket.</p>
        </div>
      </div>

      <div className="hidden md:block">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/30">
          <Ticket className="h-7 w-7" aria-hidden />
        </div>
        <h1 className="mt-6 text-3xl font-extrabold leading-tight">
          {mode === 'signin' ? 'Welcome back to ' : 'Join '}
          <span className="ievx-gradient-text">iEventPlux</span>
        </h1>
        <p className="mt-3 text-muted-foreground">
          Discover gatherings, buy tickets with mobile money, watch protected live streams and keep your QR tickets at hand.
        </p>
        <ul className="mt-6 space-y-3 text-sm">
          {[
            { icon: Church, text: 'Follow your church or ministry and never miss a service' },
            { icon: Ticket, text: 'Secure checkout with instant QR tickets' },
            { icon: ShieldCheck, text: 'Verified organizers, protected broadcasts' },
          ].map((f, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary"><f.icon className="h-4 w-4 text-primary" aria-hidden /></span>
              {f.text}
            </li>
          ))}
        </ul>
      </div>

      <div className="ievx-surface min-w-0 p-3 sm:p-5">
        <h2 className="text-xl font-bold">{mode === 'signin' ? 'Sign in' : 'Create your account'}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === 'signin' ? 'Use your email and password.' : 'It takes less than a minute.'}
        </p>
        <form onSubmit={submit} className="mt-4 space-y-3" aria-describedby={formError ? 'auth-form-error' : undefined}>
          {formError && (
            <div id="auth-form-error" role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>{formError}</p>
            </div>
          )}
          {mode === 'register' && (
            <Field>
              <FieldLabel htmlFor="displayName">Full name</FieldLabel>
              <Input id="displayName" name="displayName" autoComplete="name" placeholder="Your full name"
                required value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} />
            </Field>
          )}
          {mode === 'register' && (
            <fieldset className="min-w-0 space-y-2" aria-describedby={!phoneSignupEnabled ? 'signup-mobile-status' : undefined} disabled={busy}>
              <legend className="text-sm font-semibold">Sign up with</legend>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-border/70 bg-muted/50 p-1">
                {signupModes.map(({ value, label }) => (
                  <label key={value} className="min-w-0">
                    <input type="radio" name="signupContactMode" value={value} checked={signupMode === value}
                      disabled={value !== 'email' && !phoneSignupEnabled} onChange={() => changeSignupMode(value)}
                      className="peer sr-only" />
                    <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-1 text-center text-xs font-semibold text-muted-foreground peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-60 sm:text-sm">
                      {label}
                    </span>
                  </label>
                ))}
              </div>
              {!phoneSignupEnabled && <FieldHelp id="signup-mobile-status" role="status">
                {mobileSignup === null ? 'Checking whether SMS verification is available.' : 'Phone signup is unavailable while SMS verification is off. You can still sign up with email.'}
              </FieldHelp>}
            </fieldset>
          )}
          {showEmail && (
            <Field>
              <FieldLabel htmlFor="email">{mode === 'signin' ? 'Email or mobile number' : 'Email address'}</FieldLabel>
              <Input id="email" name="email" type={mode === 'signin' ? 'text' : 'email'} autoComplete={mode === 'signin' ? 'username' : 'email'} placeholder={mode === 'signin' ? 'Email address or mobile number' : 'you@example.com'}
                required value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            </Field>
          )}
          {showPhone && (
            <Field>
              <FieldLabel htmlFor="phone">Phone number</FieldLabel>
              <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel"
                placeholder="e.g. 024 000 0000" required value={form.phone}
                onChange={(e) => {setForm((f) => ({ ...f, phone: e.target.value }));clearPhoneProof()}} />
              <FieldHelp>We verify your number by SMS before creating your account.</FieldHelp>
              <Button type="button" variant="outline" disabled={!form.phone.trim() || sendingPhone || busy} onClick={() => void requestPhoneCode()}>
                {sendingPhone ? 'Requesting SMS code…' : phoneCodeFor ? 'Request another SMS code' : 'Send SMS verification code'}
              </Button>
              {phoneNotice && <FieldHelp role="status">{phoneNotice}</FieldHelp>}
              {phoneCodeFor === form.phone.trim() && phoneCodeFor && (
                <>
                  <FieldLabel htmlFor="signup-sms-code">SMS verification code</FieldLabel>
                  <Input id="signup-sms-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}"
                    required value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)} />
                </>
              )}
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <div className="relative">
              <Input id="password" name="password" type={showPassword ? 'text' : 'password'}
                className="pr-12" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder={mode === 'signin' ? 'Enter your password' : 'Create a strong password'}
                aria-describedby={mode === 'register' ? 'auth-password-hint' : undefined}
                required minLength={8} value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
              <button type="button"
                className="absolute right-1.5 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/25"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                title={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
            {mode === 'register' && <FieldHelp id="auth-password-hint">Use at least 8 characters.</FieldHelp>}
          </Field>
          {mode === 'signin' && (
            <div className="mb-3 flex justify-end">
              <button type="button" className="inline-flex min-h-9 items-center rounded-md px-1 text-xs font-semibold text-primary underline-offset-4 hover:underline" onClick={() => setResetOpen(true)}>Forgot password?</button>
            </div>
          )}
          {showPhone && (
            <label className="mb-4 flex items-start gap-2.5 text-sm text-muted-foreground">
              <Checkbox checked={form.marketingSms} onCheckedChange={(v) => setForm((f) => ({ ...f, marketingSms: v === true }))} />
              <span>Send me event updates and offers by SMS (transactional messages like tickets are always sent; you can unsubscribe anytime).</span>
            </label>
          )}
          {cartReturn&&guestCount>0&&<label className="flex items-start gap-2 text-sm"><Checkbox checked={copyGuest} onCheckedChange={v=>setCopyGuest(v===true)}/><span>Copy the {guestCount} guest cart items on this device into my account. Duplicate options keep the higher quantity; availability will be checked again.</span></label>}
          <Button type="submit" size="lg" variant="premium" className="w-full" loading={busy}>
            {mode === 'signin' ? 'Sign in securely' : 'Create account'}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === 'signin' ? (
            <>New to iEventPlux? <button type="button" className="efx-underline-slide-link" style={{ fontSize: 'inherit', color: 'inherit', fontWeight: 600, paddingBottom: '2px' }} onClick={() => navigate(authDestination('register'))}>Create an account</button></>
          ) : (
            <>Already have an account? <button type="button" className="efx-underline-slide-link" style={{ fontSize: 'inherit', color: 'inherit', fontWeight: 600, paddingBottom: '2px' }} onClick={() => navigate(authDestination('signin'))}>Sign in</button></>
          )}
        </p>
        {mode === 'signin' && (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary/70" aria-hidden />
            Platform staff: sign in with your staff email — you will land straight in the admin console.
          </p>
        )}
        {process.env.NODE_ENV !== 'production' && mode === 'signin' && (
          <div className="mt-5 rounded-xl border border-border/70 bg-secondary/40 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Demo accounts — one-click sign-in (dev seed)</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  onClick={() => void quickSignIn(a)}
                  disabled={busy}
                  aria-label={`Sign in as demo ${a.label}`}
                  className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/60 hover:text-primary disabled:opacity-50 ievx-press"
                >
                  {busy && form.email === a.email ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
                  {a.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] text-muted-foreground/80">All demo personas share the seed password Dev@12345 — review without hunting for credentials.</p>
          </div>
        )}
      </div>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Reset your password</DialogTitle>
            <DialogDescription>
              Request a code using your registered email or verified mobile number. All existing sessions are revoked after a successful reset.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {resetError && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{resetError}</span>
              </div>
            )}
            <Input type="text" autoComplete="username" placeholder="Email address or mobile number" value={resetEmail} onChange={(e) => {setResetEmail(e.target.value);setResetCodeSent(null);setResetCode('')}} aria-label="Password reset email or mobile number" />
            <Button className="w-full rounded-xl" disabled={resetBusy || !resetEmail.trim()} onClick={() => void requestReset()}>
              {resetBusy ? 'Sending…' : 'Send reset code'}
            </Button>
            {resetCodeSent && (
              <>
                <Input inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={resetCode} onChange={(e) => setResetCode(e.target.value)} aria-label="Reset code" />
                <div className="relative">
                  <Input type={showResetPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} className="pr-12" placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} aria-label="New password" />
                  <button
                    type="button"
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary"
                    onClick={() => setShowResetPassword((value) => !value)}
                    aria-label={showResetPassword ? 'Hide new password' : 'Show new password'}
                    aria-pressed={showResetPassword}
                  >
                    {showResetPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                </div>
                <Button className="w-full rounded-xl" disabled={resetBusy || resetCode.trim().length < 4 || newPassword.length < 8} onClick={() => void confirmReset()}>
                  {resetBusy ? 'Updating…' : 'Set new password'}
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
