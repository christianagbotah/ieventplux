import {useAdaptiveStyles} from '../ui/AppearanceProvider'
import {ThemeToggle} from '../components/ThemeToggle'
import {meetingLinkId} from '../lib/personal-meeting-links'
import {FeedbackDialog} from '../components/FeedbackDialog'
/**
 * Login — POST /api/v1/auth/login.
 *
 * Session note (honest adaptation, see src/api/client.ts): the API sets an
 * httpOnly cookie session (`ievx_session`). On the client this flow relies on
 * React Native's native cookie jar + `credentials: 'include'`; there is no
 * Bearer token to store today, so SecureStore token storage stays empty until
 * a mobile session-token endpoint exists server-side.
 */

import { useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api, ApiClientError, isBaseUrlConfigured } from '../api/client'
import { theme } from '../theme'
import { PremiumBackdrop, mobileDesign } from '../ui/PremiumUI'
import { AppBrand } from '../components/AppBrand'
import { useSession } from '../store/session'
import {useNativeCart,countNativeCart,copyGuestCartToAccount} from '../lib/shop-cart'
import type { LoginScreenProps } from '../navigation'

export default function LoginScreen({ navigation,route }: LoginScreenProps) {
 const styles=useAdaptiveStyles(baseStyles)
  const { signIn } = useSession()
  const {cart:guestCart,ready:guestReady}=useNativeCart('guest')
  const guestCount=countNativeCart(guestCart)
  const [copyGuest,setCopyGuest]=useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [resetMode, setResetMode] = useState(false)
  const [resetCodeSent, setResetCodeSent] = useState(false)
  const [resetCode, setResetCode] = useState('')
  const [resetPassword, setResetPassword] = useState('')
  const [showResetPassword, setShowResetPassword] = useState(false)

  const submit = async () => {
    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !password) {
      setError('Enter your email or mobile number and password.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await api.auth.login(normalizedEmail, password)
      if(route.params?.returnTo==='Marketplace'&&copyGuest&&guestReady)await copyGuestCartToAccount(res.user.id)
      signIn(res.user, res.memberships)
      const target=route.params?.returnTo
      switch(target){
        case 'JobStudio': navigation.replace('JobStudio');break
        case 'CreateHub': navigation.replace('CreateHub');break
        case 'OrganizerStudio': navigation.replace('OrganizerStudio');break
        case 'CreateOrganizer': navigation.replace('CreateOrganizer');break
        case 'SellerStudio': navigation.replace('SellerStudio');break
        case 'Marketplace': navigation.replace('Marketplace');break
        case 'PurchaseRequests': navigation.replace('PurchaseRequests',{id:route.params?.purchaseRequestId});break
        case 'Services': navigation.replace('Services');break
        case 'ServiceEnquiries': navigation.replace('ServiceEnquiries',{providerId:route.params?.serviceProviderId});break
        case 'Checkin': navigation.replace('Checkin');break
        case 'VerifyEmail': navigation.replace('VerifyEmail');break
        case 'PersonalMeetings': navigation.replace('PersonalMeetings',{meetingId:meetingLinkId(route.params?.meetingId)});break
        case 'DirectMessages': navigation.replace('DirectMessages');break
        case 'Notifications': navigation.replace('Notifications');break
        case 'AccountSettings': navigation.replace('AccountSettings');break
        case 'Account': navigation.replace('Account');break
        case 'MyTickets': navigation.replace('MyTickets');break
        default: navigation.replace('Discover')
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? `${err.code}: ${err.message}`
          : 'Sign-in failed. Check your connection and the API base URL.'
      )
    } finally {
      setBusy(false)
    }
  }

  const startReset = async () => {
    const normalized = email.trim().toLowerCase()
    if (!normalized) {
      setError('Enter your email or mobile number to request a password reset.')
      return
    }
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const result = await api.auth.requestReset(normalized)
      setResetCodeSent(true)
      setSuccess('If this account exists, a reset code has been sent. Check your email or SMS.')
      // The development API may expose a labelled test code; never fabricate a
      // code or claim email delivery when a live SMTP provider is unavailable.
      if (result.devResetCode) setSuccess(`DEV TEST CODE: ${result.devResetCode} — email delivery not configured.`)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Reset request failed. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  const finishReset = async () => {
    if (!resetCode.trim() || resetPassword.length < 8) {
      setError('Enter your reset code and a new password with at least 8 characters.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api.auth.confirmReset(email.trim().toLowerCase(), resetCode.trim(), resetPassword)
      setResetMode(false)
      setResetCodeSent(false)
      setResetCode('')
      setResetPassword('')
      setPassword('')
      setSuccess('Password updated. Sign in with your new password.')
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not reset password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.brandBlock}>
            <PremiumBackdrop mode="midnight"/>
            <View style={styles.brandTop}><AppBrand inverted /><ThemeToggle inverted/></View>
          </View>
          <Text style={styles.formTitle}>{resetMode ? 'Reset your password' : 'Welcome back'}</Text>
          <Text style={styles.formSub}>{resetMode ? 'Enter your registered email or mobile number.' : 'Sign in to your account.'}</Text>

          {!isBaseUrlConfigured() ? (
            <View style={styles.warningBox}>
              <Text style={styles.warningTitle}>API base URL not configured</Text>
              <Text style={styles.warningBody}>
                Set EXPO_PUBLIC_API_BASE_URL (or app.json expo.extra.apiBaseUrl) to your
                iEventPlux web deployment, then restart the dev server.
              </Text>
            </View>
          ) : null}

          <Text style={styles.label}>Email or mobile number</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={value=>{setEmail(value);setResetCodeSent(false);setResetCode('')}}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="default"
            placeholder="Email address or mobile number"
            placeholderTextColor={styles.formSub.color}
            editable={!busy}
          />

          {resetMode ? (
            <>
              {resetCodeSent ? (
                <>
                  <Text style={styles.label}>Reset code</Text>
                  <TextInput
                    style={styles.input}
                    value={resetCode}
                    onChangeText={setResetCode}
                    placeholder="Enter the code from email or SMS"
                    placeholderTextColor={styles.formSub.color}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="number-pad"
                    editable={!busy}
                    accessibilityLabel="Password reset code"
                  />
                  <Text style={styles.label}>New password</Text>
                  <View style={styles.passwordWrap}>
                    <TextInput
                      style={styles.passwordField}
                      value={resetPassword}
                      onChangeText={setResetPassword}
                      secureTextEntry={!showResetPassword}
                      placeholder="At least 8 characters"
                      placeholderTextColor={styles.formSub.color}
                      editable={!busy}
                      accessibilityLabel="New password"
                    />
                    <Pressable style={styles.eyeButton} accessibilityRole="button" accessibilityLabel={showResetPassword ? 'Hide new password' : 'Show new password'} onPress={() => setShowResetPassword((value) => !value)}>
                      <Text style={styles.eyeText}>{showResetPassword ? 'Hide' : 'Show'}</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Text style={styles.resetHint}>Enter your email and we will send a verification code. Resetting a password revokes existing sessions.</Text>
              )}
              <FeedbackDialog error={error??undefined} notice={success??undefined} kind={resetMode?'info':'success'} onDismiss={()=>{setError(null);setSuccess(null)}}/>
              <Pressable
                style={[styles.button, busy && styles.buttonDisabled]}
                onPress={() => void (resetCodeSent ? finishReset() : startReset())}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={resetCodeSent ? 'Set new password' : 'Send reset code'}
              >
                {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>{resetCodeSent ? 'Update password' : 'Send reset code'}</Text>}
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => { setResetMode(false); setError(null); setSuccess(null) }} accessibilityRole="button">
                <Text style={styles.secondaryButtonText}>Back to sign in</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordField}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="••••••••"
                  placeholderTextColor={styles.formSub.color}
                  editable={!busy}
                  accessibilityLabel="Password"
                  autoCapitalize="none"
                />
                <Pressable style={styles.eyeButton} accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} onPress={() => setShowPassword((value) => !value)}>
                  <Text style={styles.eyeText}>{showPassword ? 'Hide' : 'Show'}</Text>
                </Pressable>
              </View>
              {route.params?.returnTo==='Marketplace'&&guestCount>0?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:copyGuest}} disabled={busy||!guestReady} onPress={()=>setCopyGuest(v=>!v)} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:8,paddingVertical:6}}><Text style={{fontSize:20,color:mobileDesign.emerald}}>{copyGuest?'☑':'☐'}</Text><Text style={{flex:1,fontSize:13,color:mobileDesign.ink}}>Copy {guestCount} guest cart items into my account. Duplicate options keep the higher quantity.</Text></Pressable>:null}
              <Pressable style={styles.forgotButton} onPress={() => { setResetMode(true); setError(null); setSuccess(null) }} accessibilityRole="button" accessibilityLabel="Forgot password">
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>

              <FeedbackDialog error={error??undefined} notice={success??undefined} kind={resetMode?'info':'success'} onDismiss={()=>{setError(null);setSuccess(null)}}/>

              <Pressable
                style={[styles.button, busy && styles.buttonDisabled]}
                onPress={() => void submit()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Sign in"
              >
                {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Sign in</Text>}
              </Pressable>
            </>
          )}

          {!resetMode?<Pressable accessibilityRole="button" disabled={busy} style={styles.secondaryButton} onPress={()=>navigation.navigate('Register')}><Text style={styles.secondaryButtonText}>New to iEventPlux? Create an account</Text></Pressable>:null}
          <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={()=>navigation.navigate('AccountSettings')}><Text style={styles.secondaryButtonText}>Appearance settings</Text></Pressable>
          <Text style={styles.footnote}>
            Powered by Lightworld Technologies.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const baseStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  flex: { flex: 1 },
  container: { flexGrow: 1, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 20, justifyContent: 'center', maxWidth: 560, alignSelf: 'center', width: '100%' },
  brandBlock: { backgroundColor: mobileDesign.forestDeep, padding: 12, borderRadius: 14, marginBottom: 12, overflow:'hidden',shadowColor:mobileDesign.forestDeep,shadowOpacity:.08,shadowRadius:22,shadowOffset:{width:0,height:13},elevation:6 },
  brandTop: { flexDirection: 'row', alignItems: 'center', justifyContent:'space-between', gap: 10 },
  brandIcon: { width: 37, height: 37, borderRadius: 12, backgroundColor: '#d8f6e5', justifyContent: 'center', alignItems: 'center' },
  brandIconText: { color: '#0d6345', fontWeight: '900', fontSize: 24 },
  brandMark: { fontSize: 23, fontWeight: '900', color: '#ffffff', letterSpacing: -0.7 },
  brandHero: { fontSize: 25, lineHeight: 31, fontWeight: '900', color: '#fff', letterSpacing: -1.15 },
  brandSub: { marginTop: 4, color: '#e5f4eb', fontSize: 13, lineHeight: 21 },
  brandChips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 20, gap: 8 },
  brandChip: { backgroundColor: '#ffffff20', color: '#e6faed', fontSize: 9, fontWeight: '900', paddingVertical: 5, paddingHorizontal: 8, borderRadius: 12, letterSpacing: .7,overflow:'hidden' },
  formTitle: { fontSize: 20, color: theme.colors.text, fontWeight: '700', letterSpacing: -.75, marginBottom: 7 },
  formSub: { color: theme.colors.textMuted, fontSize: 13, marginBottom: 12 },
  warningBox: {
    backgroundColor: '#fef3c7',
    borderColor: '#fcd34d',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
    marginBottom: theme.spacing.xl,
  },
  warningTitle: { color: '#92400e', fontWeight: '700', marginBottom: theme.spacing.xs },
  warningBody: { color: '#92400e', fontSize: 12 },
  label: { color: theme.colors.text, fontWeight: '800', fontSize: 13, marginBottom: 4 },
  input: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: theme.spacing.sm,
    marginBottom: theme.spacing.lg,
    color: theme.colors.text,
    fontSize: 14,
    minHeight:44,
  },
  error: { color: theme.colors.danger, fontSize: 13, marginBottom: theme.spacing.lg },
  success: { color: theme.colors.primaryDark, fontSize: 13, marginBottom: theme.spacing.lg, lineHeight: 19 },
  resetHint: { color: theme.colors.textMuted, fontSize: 13, lineHeight: 20, marginBottom: theme.spacing.lg },
  passwordWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: theme.spacing.md },
  passwordField: { flex: 1, minWidth: 0, padding: theme.spacing.sm, color: theme.colors.text, fontSize: 14, minHeight: 44 },
  eyeButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  eyeText: { color: theme.colors.primaryDark, fontWeight: '800', fontSize: 12 },
  forgotButton: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginBottom: theme.spacing.sm },
  forgotText: { color: theme.colors.primaryDark, fontWeight: '700', fontSize: 13 },
  secondaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: theme.spacing.md },
  secondaryButtonText: { color: theme.colors.primaryDark, fontSize: 14, fontWeight: '700' },
  button: {
    backgroundColor: theme.colors.primary,
    borderRadius: 17,
    minHeight: 44,
    justifyContent:'center',
    paddingHorizontal: theme.spacing.lg,
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#ffffff', fontWeight: '600', fontSize: 14 },
  footnote: {
    marginTop: theme.spacing.xl,
    color: theme.colors.textMuted,
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'center',
  },
})
