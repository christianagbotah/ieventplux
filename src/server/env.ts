/**
 * Typed startup configuration for iEventPlux.
 *
 * Rules (see docs/ARCHITECTURE.md):
 *  - Boot-critical variables (DATABASE_URL, APP_SECRET in production) fail hard.
 *  - Provider credentials are feature-level: when absent, the affected feature
 *    reports an explicit "unavailable / simulated" status instead of faking success.
 *  - The development simulators can never be forced on in production.
 */

import { sandboxWebhookConfig } from './paystack-sandbox-ingress'
import { sandboxTransportKey } from './platform-paystack-transport'
import { productionSecretConfigured } from './hubtel/security-policy'

const isProd = process.env.NODE_ENV === 'production'
if (isProd && !productionSecretConfigured(process.env.APP_SECRET)) {
  throw new Error('Production startup refused: APP_SECRET must be a unique high-entropy value (32+ characters), not the development example.')
}

function boolFromEnv(v: string | undefined): boolean {
  return v === '1' || v === 'true' || v === 'yes'
}

export interface IntegrationStatus {
  key: string
  name: string
  // implemented → code exists; sandbox/live → verified against provider; blocked → needs credentials/contract
  stage: 'implemented' | 'sandbox-verified' | 'live-verified' | 'externally-blocked'
  configured: boolean
  mode: 'real' | 'simulated' | 'unavailable'
  detail: string
}

export interface Env {
  isProd: boolean
  databaseUrl: string
  appSecret: string
  appUrl: string
  hubtel: {
    checkoutBase: string
    checkoutClientId: string
    checkoutClientSecret: string
    sendMoneyBase: string
    sendMoneyClientId: string
    sendMoneyClientSecret: string
    sendMoneyAccountId: string
    smsBase: string
    smsClientId: string
    smsClientSecret: string
    smsSenderId: string
  }
  paymentsSimulator: boolean
  smsSimulator: boolean
  videoProvider: 'cloudflare-stream' | 'simulator'
  cfStream: { apiToken: string; accountId: string }
  smtp: { host: string; port: number; user: string; pass: string; from: string }
  worker: { port: number; secret: string }
  realtime: { port: number; secret: string }
  aiEnabled: boolean
}

const checkoutConfigured = Boolean(process.env.HUBTEL_CHECKOUT_CLIENT_ID && process.env.HUBTEL_CHECKOUT_CLIENT_SECRET)
const sendMoneyConfigured = Boolean(
  process.env.HUBTEL_SENDMONEY_CLIENT_ID && process.env.HUBTEL_SENDMONEY_CLIENT_SECRET && process.env.HUBTEL_SENDMONEY_ACCOUNT_ID
)
const smsConfigured = Boolean(process.env.HUBTEL_SMS_CLIENT_ID && process.env.HUBTEL_SMS_CLIENT_SECRET && process.env.HUBTEL_SMS_SENDER_ID)
const videoConfigured = Boolean(process.env.CF_STREAM_API_TOKEN && process.env.CF_STREAM_ACCOUNT_ID)
const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER)

const paymentsSimFlag = process.env.PAYMENTS_SIMULATOR ?? 'auto'
const smsSimFlag = process.env.SMS_SIMULATOR ?? 'auto'

// An explicit simulator force-on is refused in production (isolated simulator rule).
if (isProd && (boolFromEnv(paymentsSimFlag) || boolFromEnv(smsSimFlag))) {
  throw new Error('PAYMENTS_SIMULATOR / SMS_SIMULATOR cannot be enabled in production. Remove the override and configure real provider credentials.')
}

export const env: Env = {
  isProd,
  databaseUrl: process.env.DATABASE_URL ?? '',
  appSecret: process.env.APP_SECRET ?? (isProd ? '' : 'dev-only-insecure-secret'),
  appUrl: (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  hubtel: {
    checkoutBase: (process.env.HUBTEL_CHECKOUT_BASE ?? 'https://pay.hubtel.com').replace(/\/$/, ''),
    checkoutClientId: process.env.HUBTEL_CHECKOUT_CLIENT_ID ?? '',
    checkoutClientSecret: process.env.HUBTEL_CHECKOUT_CLIENT_SECRET ?? '',
    sendMoneyBase: (process.env.HUBTEL_SENDMONEY_BASE ?? 'https://app.hubtel.com').replace(/\/$/, ''),
    sendMoneyClientId: process.env.HUBTEL_SENDMONEY_CLIENT_ID ?? '',
    sendMoneyClientSecret: process.env.HUBTEL_SENDMONEY_CLIENT_SECRET ?? '',
    sendMoneyAccountId: process.env.HUBTEL_SENDMONEY_ACCOUNT_ID ?? '',
    smsBase: (process.env.HUBTEL_SMS_BASE ?? 'https://smsc.hubtel.com').replace(/\/$/, ''),
    smsClientId: process.env.HUBTEL_SMS_CLIENT_ID ?? '',
    smsClientSecret: process.env.HUBTEL_SMS_CLIENT_SECRET ?? '',
    smsSenderId: process.env.HUBTEL_SMS_SENDER_ID ?? '',
  },
  paymentsSimulator: !isProd && (paymentsSimFlag === 'auto' ? !checkoutConfigured : boolFromEnv(paymentsSimFlag)),
  smsSimulator: !isProd && (smsSimFlag === 'auto' ? !smsConfigured : boolFromEnv(smsSimFlag)),
  videoProvider: videoConfigured ? 'cloudflare-stream' : 'simulator',
  cfStream: { apiToken: process.env.CF_STREAM_API_TOKEN ?? '', accountId: process.env.CF_STREAM_ACCOUNT_ID ?? '' },
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'no-reply@ieventplux.local',
  },
  worker: { port: Number(process.env.WORKER_PORT ?? 3001), secret: process.env.WORKER_SECRET ?? 'dev-worker-secret' },
  realtime: { port: Number(process.env.REALTIME_PORT ?? 3003), secret: process.env.REALTIME_SECRET ?? 'dev-realtime-secret' },
  aiEnabled: (process.env.AI_CONCIERGE_ENABLED ?? 'true') !== 'false',
}

export function envValidation() {
  const errors: string[] = []
  const warnings: string[] = []
  if (!env.databaseUrl) errors.push('DATABASE_URL is required.')
  if (isProd && !process.env.APP_SECRET) errors.push('APP_SECRET is required in production.')
  if (!isProd && !process.env.APP_SECRET) warnings.push('APP_SECRET not set — using an insecure development default.')
  if (!checkoutConfigured) warnings.push(isProd ? 'HUBTEL_CHECKOUT_CLIENT_ID / SECRET not set — checkout unavailable; production never simulates a successful charge.' : 'HUBTEL_CHECKOUT_CLIENT_ID / SECRET not set — development-only payment simulator active; real charges are impossible.')
  if (!sendMoneyConfigured) warnings.push('HUBTEL_SENDMONEY_* not set — payouts are recorded and tracked but cannot be submitted to a provider.')
  if (!smsConfigured) warnings.push(isProd ? 'HUBTEL_SMS_* / HUBTEL_SMS_SENDER_ID not set — production SMS delivery unavailable; no simulated delivery.' : 'HUBTEL_SMS_* / HUBTEL_SMS_SENDER_ID not set — development-only SMS simulator active.')
  if (!videoConfigured) warnings.push('CF_STREAM_* not set — live delivery uses the clearly-labelled synthetic stream renderer.')
  if (!smtpConfigured) warnings.push('SMTP_* not set — email delivery is queued with truthful "SUPPRESSED" status.')
  if (process.env.SMILE_ID_BIOMETRIC_ENABLED !== '1') warnings.push('Smile ID biometric verification is disabled — encrypted document upload and manual review remain available.')
  return { errors, warnings }
}

export async function integrationStatuses(): Promise<IntegrationStatus[]> {
  const { resolveHubtelCreds, hubtelCredentialsView, paymentsSimulatorActive, smsSimulatorActive } = await import('./hubtel/credentials')
  const creds = await resolveHubtelCreds()
  const view = hubtelCredentialsView(creds)
  const checkoutSim = paymentsSimulatorActive(creds)
  const smsSim = smsSimulatorActive(creds)
  const { resolveSmtpConfig } = await import('./communications-config')
  const smtpLive = await resolveSmtpConfig()
  // A feature toggle is not evidence that the external LLM SDK can initialize.
  // This probes local SDK configuration only, not billable AI generation.
  let aiConfigured = false
  if (env.aiEnabled) {
    try {
      const { llmClient } = await import('./ai/llm')
      await llmClient()
      aiConfigured = true
    } catch { /* Missing/unreadable provider credentials: unavailable, never simulated. */ }
  }
  const { smileProviderStatus } = await import('./identity-provider/smile')
  const biometric = smileProviderStatus()
  let paystackTestReady=false
  try{sandboxTransportKey(process.env);paystackTestReady=true}catch{/* Disabled until explicitly configured. */}
  const webhook=sandboxWebhookConfig(process.env)
  return [
    {
      key:'paystack-checkout',
      name:'Paystack marketplace collections (preferred, test only)',
      stage:paystackTestReady?'implemented':'externally-blocked',
      configured:paystackTestReady,
      mode:'unavailable',
      detail:paystackTestReady?'Test certification configured; customer checkout and live settlement remain disabled. '+(webhook.enabled?'Test webhook configured.':'Test webhook not configured.'):'Paystack test credentials and explicit certification enablement required. Live money is not enabled.',
    },
    {
      key: 'identity-verification',
      name: 'Smile ID document + liveness verification',
      stage: biometric.ready ? 'implemented' : 'externally-blocked',
      configured: biometric.configured,
      mode: biometric.ready ? 'real' : 'unavailable',
      detail: biometric.ready
        ? `Server SDK configured for ${biometric.mode} (guided Smile ID camera enabled; human approval still required).`
        : `Not activated: ${biometric.requirements.join(', ')}. Identity documents remain under encrypted manual review.`,
    },
    {
      key: 'hubtel-checkout',
      name: 'Hubtel Online Checkout (collections)',
      stage: 'implemented',
      configured: view.checkout.configured,
      mode: checkoutSim ? 'simulated' : view.checkout.configured ? 'real' : 'unavailable',
      detail: view.checkout.configured
        ? `Real adapter active (initiate/callback/reconciliation paths) · credentials source: ${view.checkout.source}. Sandbox verification with the connection probe still pending.`
        : isProd
          ? 'Credentials absent — live checkout UNAVAILABLE. Production never falls back to a payment simulator.'
          : 'Credentials absent — isolated dev simulator active. Orders, callbacks, reconciliation and ledger run locally against the database; only the provider boundary is simulated. Save Hubtel keys in Admin → Integrations to switch.',
    },
    {
      key: 'hubtel-sendmoney',
      name: 'Hubtel Send Money (payouts)',
      stage: 'externally-blocked',
      configured: view.sendMoney.configured,
      mode: view.sendMoney.configured ? 'real' : 'unavailable',
      detail: view.sendMoney.configured
        ? `Adapter configured (credentials source: ${view.sendMoney.source}); provider submission requires sandbox verification before live payouts.`
        : 'Credentials + merchant agreement required. Payout requests/approvals/journals work; provider submission is blocked and clearly labelled.',
    },
    {
      key: 'hubtel-sms',
      name: 'Hubtel SMS',
      stage: 'implemented',
      configured: view.sms.configured,
      mode: smsSim ? 'simulated' : view.sms.configured ? 'real' : 'unavailable',
      detail: view.sms.configured
        ? `Real adapter active (send + delivery status) · credentials source: ${view.sms.source}. Verify the approved sender ID with the provider before live sends.`
        : isProd
          ? 'Credentials absent — live SMS UNAVAILABLE. Production never simulates delivery.'
          : 'Credentials absent — dev simulator marks messages ACCEPTED→DELIVERED locally. API acceptance is never shown as confirmed handset delivery.',
    },
    {
      key: 'cloudflare-stream',
      name: 'Cloudflare Stream (live video)',
      stage: 'externally-blocked',
      configured: videoConfigured,
      mode: env.videoProvider === 'simulator' ? 'simulated' : 'unavailable',
      detail:
        env.videoProvider === 'simulator'
          ? 'No CF_STREAM credentials — entitlement-gated synthetic playback is used and labelled. Ingest keys are generated but not live.'
          : 'Stream credentials present, but real lifecycle is disabled until provider permissions, ingest, signed playback and recording are verified.',
    },
    {
      key: 'smtp-email',
      name: 'SMTP email',
      stage: 'implemented',
      configured: smtpLive.configured,
      mode: smtpLive.configured ? 'real' : 'unavailable',
      detail: smtpLive.configured ? (smtpLive.transport === 'loopback' ? 'Local SMTP relay configured. Provider acceptance and recipient delivery require separate testing.' : `SMTP settings available via ${smtpLive.source}. SMTP acceptance and recipient delivery have not yet been verified.`) : 'SMTP credentials incomplete — email messages are suppressed until the provider is configured.',
    },
    {
      key: 'ai-concierge',
      name: 'AI concierge (LLM + voice)',
      stage: aiConfigured ? 'implemented' : 'externally-blocked',
      configured: aiConfigured,
      mode: aiConfigured ? 'real' : 'unavailable',
      detail: aiConfigured
        ? 'Z.ai SDK credentials are locally readable. A successful external response and production provider entitlement have not been verified by this status check.'
        : env.aiEnabled ? 'AI is enabled in settings but provider SDK configuration is absent or invalid. AI generation remains unavailable.' : 'Disabled via AI_CONCIERGE_ENABLED=false.',
    },
    {
      key: 'realtime',
      name: 'Realtime service (socket.io)',
      stage: 'implemented',
      configured: true,
      mode: 'real',
      detail: 'Live chat / presence / notification push via the gateway WebSocket route.',
    },
  ]
}
