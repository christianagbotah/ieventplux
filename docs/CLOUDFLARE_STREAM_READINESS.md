# Cloudflare Stream provider readiness

Adapted from iSusuPro's private configuration and independent read-check architecture, not its DNS token. DNS zone authorization is not account-level Stream authorization.

- Provision project-specific CF_STREAM_ACCOUNT_ID and CF_STREAM_API_TOKEN using approved protected server configuration. Never copy a DNS credential into an application.
- Official API: https://developers.cloudflare.com/api/resources/stream/subresources/live_inputs/methods/list/
- Operator probe: bun run scripts/check-stream-readiness.ts, from a trusted source checkout with approved project-specific environment already supplied. Emits only status flags, no media inventory or credential values. No provider writes. Read permission does not prove Stream Write permission.
- While credentials are present but real lifecycle is unverified, health accurately reports unavailable and playback/start/end remain blocked. Without Stream credentials the existing explicitly synthetic UAT stays unchanged.
- Remaining: durable per-broadcast provisioning claim and independent input identity reconciliation; private recording requiring signed URLs from creation; owner-only RTMPS credentials; provider ingest state and independently available recording; signed entitlement-bound playback with short expiry and revocation design; physical encoder/viewer tests and cost limits. Real write activation requires Stream permission and a certified lifecycle, not just a successful list request.

No external account mutation, DNS operation, billable stream or live input creation performed.

## 2026-12-03 — Private input transport slice
Internal-only transport for disabled input provisioning, independent exact input read and disabling a bound input. Fixed API origin, no credential redirects, redacted results, explicit certification flag, deterministic operation tag scoped to account/broadcast/claim, no automatic write retries. Create requests require automatic recording with signed URLs; a separate read must confirm input identity, claim tag, private settings and enabled state. The provider's documented idempotency window is six hours; this is not a durable local operation claim or permission to retry unknown writes. Never returns raw ingest secrets, signs playback tokens or deletes media. No API handler calls this transport; all existing runtime simulator/live gates remain unchanged. Durable database claim, secure organizer credential delivery, lifecycle/recording and signed entitlement playback integration, provider test, cost limits and certification remain mandatory.
References: https://developers.cloudflare.com/api/resources/stream/subresources/live_inputs/methods/create/ and https://developers.cloudflare.com/api/resources/stream/subresources/live_inputs/methods/update/ .
