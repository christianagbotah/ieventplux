import {validSmsInput,safeSmsMessageId} from './sms-policy'
import {sendHubtelSms,observeHubtelSms} from './sms-transport'
/**
 * Hubtel SMS adapter.
 *
 * VERIFICATION STATUS (docs/PROVIDER_CAPABILITIES.md): implemented against the
 * documented v1 send contract (POST /v1/messages/send, Basic auth, From = approved
 * sender ID) with delivery-state tracking. NOT sandbox-verified — no credentials
 * supplied. Re-verify against https://code.hubtel.com/docs/guides/sms-delivery.
 *
 * Rules implemented:
 *  - API acceptance ≠ handset delivery: SENT → ACCEPTED only after provider ack;
 *    DELIVERED only from a documented delivery state.
 *  - Segment estimation (GSM-7 vs Unicode) shown BEFORE bulk sends.
 *  - Development simulator is explicit and never sends live messages.
 */

export interface SmsSendResult {
  ok: boolean
  provider: 'HUBTEL' | 'SIMULATOR'
  messageId?: string
  error?: string
}

export async function sendSms(params: { to: string; body: string; purpose: string }): Promise<SmsSendResult> {
  if (!validSmsInput(params.to,params.body)) return {ok:false,provider:'HUBTEL',error:'Invalid SMS recipient or message.'}
  // Round 14: dynamic simulator gate + per-request credential resolution
  // (admin-saved keys override env without a redeploy).
  const { resolveHubtelCreds, smsSimulatorActive } = await import('./credentials')
  const creds = await resolveHubtelCreds()
  if (smsSimulatorActive(creds)) {
    return { ok: true, provider: 'SIMULATOR', messageId: `SIM-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
  }
  return sendHubtelSms(creds.sms,params.to,params.body)
}

export type SmsDeliveryState = 'ACCEPTED' | 'DELIVERED' | 'FAILED' | 'UNKNOWN'

export async function checkSmsDelivery(messageId: string): Promise<{ ok: boolean; state: SmsDeliveryState; detail?: string }> {
  if (!safeSmsMessageId(messageId)) return {ok:false,state:'UNKNOWN',detail:'Invalid message ID.'}
  const { resolveHubtelCreds, smsSimulatorActive } = await import('./credentials')
  const creds = await resolveHubtelCreds()
  if (smsSimulatorActive(creds)) {
    // Dev simulator: acceptance then simulated handset delivery (explicitly not a real delivery report).
    return { ok: true, state: 'ACCEPTED' }
  }
  return observeHubtelSms(creds.sms,messageId)
}

/** GSM 03.38 single-SMS segment = 160 chars; Unicode (UCS-2) = 70 chars/segment. */
export function estimateSegments(body: string): { segments: number; encoding: 'GSM-7' | 'UCS-2'; chars: number } {
  const isGsm = /^[\r\n@£$¥èéùìòÇ\nØø\rÅåΔΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^_{}\\~|€]*$/.test(body)
  const perSegment = isGsm ? 160 : 70
  const chars = [...body].length
  const segments = chars === 0 ? 0 : Math.ceil(chars / perSegment)
  return { segments, encoding: isGsm ? 'GSM-7' : 'UCS-2', chars }
}
