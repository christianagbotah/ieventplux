# Cloudflare Stream provider readiness

Adapted from iSusuPro's private configuration and independent read-check architecture, not its DNS token. DNS zone authorization is not account-level Stream authorization.

- Provision project-specific CF_STREAM_ACCOUNT_ID and CF_STREAM_API_TOKEN using approved protected server configuration. Never copy a DNS credential into an application.
- Official API: https://developers.cloudflare.com/api/resources/stream/subresources/live_inputs/methods/list/
- Operator probe: bun run scripts/check-stream-readiness.ts, from a trusted source checkout with approved project-specific environment already supplied. Emits only status flags, no media inventory or credential values. No provider writes. Read permission does not prove Stream Write permission.
- While credentials are present but real lifecycle is unverified, health accurately reports unavailable and playback/start/end remain blocked. Without Stream credentials the existing explicitly synthetic UAT stays unchanged.
- Remaining: durable per-broadcast provisioning claim and independent input identity reconciliation; private recording requiring signed URLs from creation; owner-only RTMPS credentials; provider ingest state and independently available recording; signed entitlement-bound playback with short expiry and revocation design; physical encoder/viewer tests and cost limits. Real write activation requires Stream permission and a certified lifecycle, not just a successful list request.

No external account mutation, DNS operation, billable stream or live input creation performed.
