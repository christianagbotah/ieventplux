# iEventPlux — Go-Live Checklist (the launch procedure)

**Current policy (2026-12-06):** The existing HTTPS deployment is a controlled pilot, not commercial launch approval. This runbook supersedes the historical Round 35 provider and deployment instructions. Current third-party collection policy is mandatory provider-managed direct settlement; no collection-then-transfer fallback. See [direct settlement policy](marketplace-direct-settlement.md), [Paystack adapter evidence](PLATFORM_PAYSTACK_ADAPTER.md) and [runtime retention](RUNTIME_RETENTION.md). Execute each gate for its specific release and country. Do not infer provider capability or approval from CI, a health check or an earlier sandbox receipt. Keep credentials, participant identifiers and restricted evidence outside this public repository.

---

## Gate 0 — Pre-flight (all verifiable before credentials arrive)

| # | Check | Command / where | Pass condition |
|---|---|---|---|
| 0.1 | CI green on latest main | https://github.com/christianagbotah/ieventplux/actions | web + mobile + production-build + personal-meeting-integration jobs `success` on the EXACT release commit |
| 0.2 | Zero boot-validation errors | `curl -fsS https://<deployment-domain>/api/v1/health \| jq .validation.errors` | `[]` |
| 0.3 | Env completeness audit | `grep -rhoE "process\.env\.[A-Z_0-9]+" src/ scripts/ \| …` vs `.env.example` | current configuration contract reviewed; log key names only |
| 0.4 | Backup taken AND restored successfully | Current scheduled database and file backups; isolated native PostgreSQL restore | Every restored table count matches; private/media archives, referenced files and encryption-key recovery verified in an isolated environment |
| 0.5 | Isolated DEVELOPMENT smoke suite green | `bun run smoke` against seeded test DB only | All current cases pass — NEVER aim this suite at a real deployment |
| 0.6 | Secrets ledger (operator) | `.env` filled from `.env.example` | approved test credentials for each enabled purpose, with live secrets separate |

**Abort if:** any row fails. Fix in development first — never debug on launch day.

---

## Gate 1 — External provider certification (configured is not verified)

### 1.1 Third-party sales and paid access — Paystack direct settlement

Obtain provider approval for the marketplace merchant and each beneficiary category. Resolve the actual verified organization/store recipient on the server; verify permitted country, currency, channel, account identity, fees and split support. Sandbox evidence must independently match the immutable purpose, reference, amount, currency and recipient. Test signed webhook replay, allocation, provider settlement, refunds, chargebacks and reconciliation. A collection receipt alone is not settlement evidence. Do not activate paid ticket, souvenir, marketplace, voting or other third-party purchase paths until their own certification passes. Free access and non-binding purchase requests remain independent.

### 1.2 Platform-owned revenue and legacy liabilities

Hubtel is restricted to separately certified platform-owned revenue and SMS. Do not use legacy organizer payouts, manual distribution, or a wallet as a fallback for third-party collections. Reconcile historic liabilities without changing their meaning. Verify any subscription, promotion or advertising charge against its exact entitlement and invoice before enabling that purpose. Obtain separate operator approval for live financial acceptance; do not assume sandbox success authorizes live charging.

### 1.3 SMS

Use approved test credentials and sender identity; independently verify callback and recipient delivery. No simulated success on production.

### 1.4 Transactional email

Confirm actual inbox receipt of authorized test messages, alongside truthful delivery status. An accepted SMTP relay alone does not certify receipt.

### 1.5 Streaming

Verify authorized test ingest, entitled live playback, provider-confirmed stop and replay. Label or disable synthetic media; never treat it as provider evidence. Meeting SFU acceptance is independent of broadcast streaming.

**Abort paid or provider-dependent activation** if any relevant gate is absent, ambiguous or failed. Preserve the controlled pilot and all existing safeguards. Do not activate unapproved live keys.

---

## Gate 2 — Exact release build and acceptance

Require green CI, including production build and meeting integration, on the exact source revision. Obtain source-light web, worker, realtime, monitor and SFU guard archives from the approved GitHub Actions build and validate source identity, archive checksums, safe paths and byte equality. Rehearse boot and relevant browser/native journeys on isolated infrastructure, using synthetic test credentials and no production callbacks. Retain a compatible, verified rollback set. No hot-patching or stale source checkout builds on the VPS.

---

## Gate 3 — Existing deployment cutover

Follow the current service topology and [runtime retention runbook](RUNTIME_RETENTION.md), not the original example Caddy deployment. Use the existing shared and project deployment locks. Verify all seven services (web, worker, realtime, monitor, SFU guard, SFU and PostgreSQL), exact active and target runtime identities, schema compatibility, fresh verified database backup, protected private files and persistent uploads, and isolated rollback rehearsal.

Before restarting application services, require zero live event/personal meetings, live broadcasts, active playback sessions, recent payment attempts, initializing checkout and running jobs, plus zero realtime rooms/connections and no active media participants. Recheck at the cutover boundary; hold on unknown or nonzero activity. An empty media room does not authorize forcibly ending a durable meeting record. Hosts should close meetings normally. Do not run a production demo seed or unreviewed schema push.

Promote only the verified code artifact. Confirm exact process working directories and local/public health and smoke checks. Restore prior service configuration and compatible runtime on failed activation; do not automatically restore the production database. Refresh the verified retention selection only after accepted deployment and rollback evidence, under the existing retention safety controls. Keep persistent state separate from releases.

---

## Gate 4 — Post-deploy verification (on the production URL)

| # | Check | Pass condition |
|---|---|---|
| 4.1 | `PROD_SMOKE_BASE_URL=https://<domain>/api/v1 REQUIRE_LIVE_INTEGRATIONS=1 bun run prod:smoke` | Read-only GET checks pass; no simulated collections/SMS; legacy Hubtel Send Money dispatch remains unavailable. The strict gate requires real configured Paystack direct settlement, Hubtel platform checkout/SMS, streaming and SMTP adapters; test-only configuration is insufficient. This is NOT proof that providers work — verify Gate 1. Do NOT run `bun run smoke` on production (demo logins, orders, callbacks, and password reset writes). |
| 4.2 | Authorized financial acceptance | Independently verified per-purpose provider evidence, exact entitlement and allocation/settlement/refund reconciliation; separately approved live test only |
| 4.3 | Ops monitor cycle on prod | `bun run ops:monitor -- --once` → 4/4 UP; admin Ops Health shows the targets |
| 4.4 | Backup + RESTORE rehearsal from production data | Verify scheduled snapshots, restore to separate infrastructure, compare counts and file references, authenticate encrypted documents. Never overwrite live data. |
| 4.5 | Worker queue | admin Outbox: no unresolved `DEAD` jobs; protected worker diagnostics healthy |
| 4.6 | Audit trail | admin Audit shows the launch actions (org verify, event publish, test charge) |

---

The default read-only smoke without REQUIRE_LIVE_INTEGRATIONS=1 verifies controlled-pilot health only. It must never be used to claim commercial launch readiness.

## Gate 5 — Physical-device and distribution acceptance

1. Install the exact verified Android QA APK on representative physical devices; test the corresponding iOS native build and any distributed desktop installer separately. Emulator results alone do not certify hardware.
2. Verify the core journeys on-device in isolated staging first, then authorized pilot acceptance against the production URL:
   sign-in → browse/discover → buy (only a certified provider-managed direct-settlement checkout opens) → wallet + QR ticket renders;
   staff: roster download → scan → check-in → offline queue syncs on reconnect.
3. Store submission (Google Play / App Store): developer accounts, screenshots, privacy policy URL,
   data-safety disclosures. Store billing config required before enabling digital purchases in-app
   (third-party physical-ticket payments must use a certified direct-settlement route).
4. **Abort if:** anything beyond cosmetic issues — a crash on-device is a stop-ship for mobile release
   (the web platform can launch independently of the stores).

---

## Gate 6 — Go / No-Go

**GO requires:** all applicable exact-release gates above, independent external-provider certification for each enabled purpose, confirmed admin access with no demo identities, verified cutover and rollback, tested independent offsite database/file/key recovery, and an explicit operator go/no-go decision for the intended launch scope. Record exclusions rather than claiming blanket certification. Physical-device/store acceptance is required for native distribution; web-only launch must not imply native acceptance.

**Launch may proceed WITHOUT mobile stores** (web-first launch is legitimate — the mobile apps follow
when Gate 5 completes).

**Rollback (any gate):** stop the affected services → restore a compatible previous application release (not database by default) → start → `bun run prod:smoke`. Restoring a database with live payments is a separate, high-risk incident operation requiring reconciliation and an approved recovery point. See DEPLOYMENT.md §9.

---

## Standing drills (post-launch)

- **Monthly restore rehearsal:** backup → isolated restore → table counts and file-reference checks → encrypted-document authentication and independent recovery-key availability. Never overwrite production. Remove disposable scratch data only under the approved cleanup policy.
- **Weekly monitor review:** admin Ops Health — alert trail should show only known transitions; zero open alerts.
- **After every round push:** confirm CI green before deploying the new commit.
