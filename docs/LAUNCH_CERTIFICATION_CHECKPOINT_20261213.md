# Launch certification checkpoint — 2026-12-13

This is an engineering handoff, not a production or financial approval. All actual credential values and participant/provider identifiers belong in protected operator configuration, not this repository or chat. Keep all provider mutation gates off until the exact approved release and test scope are verified.

## Verified source baseline
- Main: `a185024a6da88dc2658840c4d5c12f50c4af2eb1`, CI 49168659806 and packaging 49168659794 passed.
- Marketplace test preparation, hosted checkout, independent collection and finance observation are merged. They do not authorize fulfilment, allocation or actual settlement.
- Private stream start, stop-worker evidence, recording binding and signed private replay are merged. They do not certify native camera publishing or live audience playback.
- PR #425: product-first Android Shop and visual improvements. Exact visual run failed on camera close visibility; correction must pass the full matrix and owner design review.
- PR #437: private external encoder preparation and transient owner-only settings. Original CI failed during repeated disabled-route checks; corrected test must pass before merge.

## Remaining gates and acceptance
| Gate | Operator prerequisite | Required acceptance (not inferred from configuration) |
|---|---|---|
| Stream | Project Stream account/token, player hostname and explicit reserved-minute budgets; exact approved test broadcast/owner | Read-only readiness probe; disabled input identity, trusted encoder connection and actual media, independent stop and disconnect, selected private recording, signed playback, measured provider usage and key handling. Native camera publishing and entitlement-bound public live playback remain implementation/acceptance work. |
| Paystack | Approved Ghana marketplace merchant, sandbox-only credentials, verified test recipient and signing scheme, operator-selected buyer/request/amount | Direct/split sandbox collection and authenticated webhook replay, independently observed allocation and provider settlement, refund/dispute and stock/fulfilment reconciliation. No live charging or collect-then-transfer fallback. |
| AI | Protected server SDK provider configuration | Actual harmless test reply, ASR and TTS using synthetic or authorized audio, latency/error handling, privacy and device acceptance. Client construction is not proof of provider delivery. |
| UI | Exact approved design references | Compare actual web, Android/iOS and Windows captures, verify light/dark, small and large type, card heights, cart/checkout and accessibility. Emulator acceptance is not owner or physical-device acceptance. |
| Deployment | Authorized production staging/promotion environment | Exact source CI/artifact identity, isolated restore of current DB + files/media + key recovery, offsite verification, schema compatibility, idle-service checks and coherent rollback. Promote under existing release locks and verify all runtime identities. |

See [go-live runbook](GO_LIVE.md), [direct settlement policy](marketplace-direct-settlement.md), [Cloudflare readiness](CLOUDFLARE_STREAM_READINESS.md) and the fail-closed configuration examples in [environment template](../.env.example). No commercial activation or deployment is authorized by this checkpoint.
