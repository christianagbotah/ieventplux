## 2026-12-07 — Organizer broadcast history and release-blocking design feedback
- [ ] Private organizer broadcast listing: replace silent 40-record truncation with bounded pages on web and Android, preserve account/organization authorization and private projections, and expose invited-only scheduling on web. Exact CI and deployed acceptance pending.
- [ ] Owner rejected current visual design; issue #393 tracks reference-driven rebuild and device/web visual acceptance. CI alone cannot close it. Missing reference images do not block unrelated functional work.

- [x] Diagnosed the first Android 16 emulator CI failure as runner infrastructure, not APK rejection: GitHub-hosted Ubuntu has no KVM and the emulator exits with `Software CPU emulation (-accel off) is not supported`. Enabled the emulator's documented TCG software-CPU fallback (`ANDROID_I_WANT_MY_TCG=yes`) and corrected shell CR stripping; re-run the exact APK install/launch gate on the updated branch.
## 2026-12-03 — Android 16 APK installation failure investigation
- [x] Downloaded the actual previous working and current failing GitHub Actions APK artifacts and compared their ZIP contents, SHA-256 identities and build logs. Both are standalone 140 MB APKs; both pass GitHub apksigner verification and carry the same QA signing certificate fingerprint. Both APK ZIP CRC sweeps pass, and each published GitHub release asset SHA-256/size exactly matches its corresponding CI artifact.
- [x] Confirmed AndroidManifest.xml, resources.arsc, all five DEX files, every packaged native library and the complete APK entry set are byte-identical. Only assets/app.config (revision/build timestamp) and assets/index.android.bundle differ. Therefore the changed application JavaScript is not itself a plausible Android Package Manager parse/signature cause; no native/package configuration regression is visible in this comparison.
- [ ] New branch fix/android-16-install-verification adds zipalign + aapt metadata validation, verbose signing verification, and an Android 16/API 36 emulator job that installs and launches the exact APK artifact before release publication. Run exact-head CI and resolve any emulator/action failures before merging.
- [ ] Obtain the Samsung Package Installer's exact failure result on the user's Galaxy A15 (SM-A155F, Android 16). If the Android 16 emulator installs the APK, investigate device-specific package-manager state, storage/security policy, and capture a device-side install result via ADB/logcat; do not label the APK fixed until the physical-device install succeeds.
- [ ] Keep the previous known-working release available; do not overwrite immutable release assets or rotate the QA signing identity. Publish only after Android 16 emulator install and launch pass.

## 2026-12-03 — Organizer studio stop control
- [ ] Build on PR #355 stop-only reconciliation (STOP_BOUND, exact operator identity, independent opt-in and fake-provider real-DB regression). Do not duplicate or weaken that safety path.
- [ ] Private organizer list projection and web studio stop control: distinguish pending from independently verified disconnection; hide synthetic controls for provider-bound rows; never expose provider or owner identifiers. Isolated HTTP regression and full CI pending.
- [ ] Native organizer streaming management is not yet implemented; add matching status/control after native surface and device acceptance. Provider start/deadlines, private playback, metering and reconciliation remain open.

## 2026-12-03 — Stop-only provider reconciliation
- [x] PRs #349, #353 and #354 passed exact-head CI and merged; #354 includes owner-authorized stop and bounded retry. Combined main packaging/CI and production promotion remain separate.
- [ ] Add separately gated internal exact UID/operation stop-only binding for an unbound durable intent. A connected input is STOP_BOUND rather than falsely marked disabled; no credential reveal, owner change, provisioning or reservation release. Isolated real DB / fake transport verifies CAS, mismatched identity, concurrent retry, cooldown and verified disconnection. No operator route or external calls; CI pending.
- [ ] Next: authorized operator reconciliation entry point, real start/deadline with cumulative budget, signed playback/replay, native/web studio controls and live provider certification. Retention controller integration and offsite backup acceptance remain open.

## 2026-12-03 — Owner stop control and bounded retry
- [ ] Add private owner-only `request-stop` HTTP action, including ownership transfer, stale-user fence, idempotent pending intent, reservation preservation and isolated HTTP regression. No provider calls from the route.
- [ ] Add opt-in worker tick for exact bound pending claims on the configured account, two per tick with a durable compare-and-set retry cooldown. Unknown claims remain pending; no provisioning, start, playback or reservation release. CI and rollout pending; real provider certification remains gated.
- [ ] Next: independently reconcile unknown claims after ownership transfer, real start/deadline and verified playback/replay; native and web studio controls and provider metering. No production provider flag activation.

## 2026-12-03 — Stop intent and consolidated release checkpoint
- [x] PR #348 passed CI 47108321027 and all five runtime artifact jobs in 47108321036; merged as 6cf005a. Main CI and runtime packaging passed; production rollout remains separate.
- [ ] PR #349: durable stop request timestamp (including unknown unbound claims), owner-authorized request, exact configured-account processor, independent disabled/disconnected proof, and credential reveal fence. Additive migration and idempotent disposable DB rehearsal; original head CI and packaging passed; rerun on merged branch required. No provider execution, worker scheduling or public control route.
- [ ] Next: integrate authorized stop control and bounded worker retries, provider start/deadline enforcement, private playback/replay selection, metering and billing reconciliation. Retain cumulative reservations until independently certified reconciliation. Actual media, payment and AI/SMS certification remain gated.

## 2026-12-03 — Historical release cleanup complete
- [x] Deleted all 180 superseded directories; verified only the ten current and previous known-good component directories remain. Release-tree allocated bytes 47,817,494,528 → 1,752,494,080. Shared VPS utilization observed 90% → 75%; shared filesystem changes are not attributable exclusively to this project.
- [x] Removed 156 durable runtimes, 18 redundant source/build checkouts and six legacy runtime trees. Archived extra browser assets and protected source/fixture files privately; migrated the historical browser-asset helper and superseded service path references, with unchanged effective restart configuration. Six expired CI revisions rebuilt from exact GitHub source, published as distinct recovery prereleases and re-downloaded with checksums; original runtime bytes retained in private compressed escrow. Exact removed-path/size inventory and completion report stored privately.
- [x] Rechecked production web/API/database, all five runtime services, SFU, public read-only smoke and backup service/timer. Verified isolated previous-release schema/boot rehearsal. No live deployment switch or production data deletion.
- [ ] Finish deployment-controller automatic receipt/manifest refresh on each successful rollout, archive policy integration, signed-in physical-client/media acceptance and full/offsite backup restore certification. Keep existing fail-closed normal retention policy; do not treat historical rebuilt recovery as original byte identity.

## 2026-12-03 — Verified runtime retirement continuation
- [x] Archived 117 verified consumed/temporary deployment packages across the earlier cleanup passes (9,664,892,928 allocated bytes), no older eligible private deployment archive or reviewed temporary archive remained. Recent and protected packages retained.
- [x] Confirmed the current and immediately previous coherent five-component production releases from deployment evidence. Downloaded and checksum-verified the previous bundle; isolated web, worker, realtime, monitor and SFU guard boot and disposable schema restoration passed after correcting the realtime HTTPS test configuration. Active source unchanged with respect to schema since backup. This is a schema/boot rehearsal, not a full backup restoration or live media acceptance.
- [x] Exact retention CI passed; installed five-component script and activated root-only manifest with genuine receipt. First completed pass retired 32 obsolete runtime directories (6,525,198,336 allocated bytes; recorded filesystem free-space delta 6,198,099,968 bytes); all active components preserved and healthy. Private evidence contains exact paths and SHA identities.
- [x] Archived 163 confirmed inert historical configuration snapshots with original hashes and private path provenance; six independently checked generated dependency/cache directories removed. Two generated mobile dependency paths held for sensitive filename review.
- [ ] Finish remaining exact durable artifact verification and byte comparisons, reconcile additional static asset exceptions, old source clones and missing recovery assets. Keep the actual previous known-good runtime set; do not force-delete unknown files or overwrite historical package digests. Recheck public health, authentication/media and backup/rollback; record final measured sizes. Controller-wide automatic receipt refresh and full/offsite backup acceptance remain open.

## 2026-12-03 — Mandatory VPS storage incident and retention policy
- [x] Document project-scoped two-release retention and GitHub-first runtime policy in [VPS_STORAGE_POLICY.md](VPS_STORAGE_POLICY.md); preserve private evidence and protected resources.
- [ ] Reconcile stale runtime manifest against the five active component identities and coherent previous known-good set; independently verify archive bytes, database compatibility and isolated rollback boot receipt. Never manufacture acceptance or override stale-state refusal.
- [ ] Five-component retention and explicit legacy-manifest upgrade implemented in candidate source; require CI, isolated rollback receipt and installation before activation. Ephemeral-only runtime candidates held.
- [x] Initial verified archive cleanup: twelve duplicate consumed archives removed, 1,158,684,672 allocated bytes; all twelve matching durable release downloads checksum-verified. Public health and backup checksums passed; private evidence retained. Root utilization observed 90% to 89%, shared changes not solely attributable to this project.
- [ ] Remaining archive review: thirty older files with durable tags require exact recovery and reference proofs; other archives held for recent/protected status or missing durable releases. Shared deployment lock collision must not be bypassed.
- [ ] Complete verified inactive archive, worktree and runtime cleanup; retain unknown data and unique changes. Extend retention and controller integration to guard/monitor and each deployment environment; use the existing locks, path watcher and central monitoring, not new global jobs.
- [ ] Validate dry-run, exact digest review, scheduled maintenance, project log policy, authentication/media smoke, backup restoration and offsite recovery. Record actual removed bytes and private evidence; do not claim full compliance until verified.

## 2026-12-03 — Web and native concierge parity
- [ ] Advertise catalogue chat separately from model availability; allow signed-in text chat when the model is absent, keep microphone disabled, label local/catalogue turns on web and native. Capability/response regressions and matching native build required. No provider activation.

## 2026-12-03 — Service category classification
- [ ] Elevated independent Ghana custom-category classification to supported category only, stale-row guard, private pending state preserved, credential expiry cleared, audit history and administrator portal selector. Separate approval remains required; regulated categories and nonpilot countries remain blocked. Unknown categories without an appropriate supported match stay private. Isolated HTTP acceptance covers unauthorized, stale and duplicate classification, private state and audit evidence; full CI and delivery pending.

## 2026-12-03 — SMS segment accuracy
- [x] PR 347 concierge/support/catalogue changes passed all nine checks and merged 499224f; production rollout pending.
- [ ] Standard GSM-7 and Unicode concatenated segment estimator, extension characters and surrogate pairs; preserve existing API response shape. Verify unit tests and both CI paths. Provider billing may differ; no message sent.
- [ ] Continue external SMS delivery, real payment and streaming certification, native acceptance and deployment retention gates separately.

## 2026-12-03 — Concierge local support and voice fallback
- [x] PR 346 all nine checks passed; server-authoritative reservation limits merged 978261f. Runtime rollout pending.
- [ ] Correct generic ticket discovery vs account support; keep account-support turns local, move model context behind validation/rate limits, and degrade recognized voice turns to catalogue text if model generation fails. Focused regression and full CI pending.
- [ ] Actual AI speech recognition/synthesis and model certification remain provider-dependent; no external calls made in development.

## 2026-12-03 — Server-authoritative streaming budget
- [x] PR #345 full CI and all five artifact jobs passed; stale heartbeat HTTP regression verified. Merged 30b3996, runtime rollout pending.
- [ ] Require protected server account and cumulative minute/viewer-minute caps before internal provisioning; organizer cannot supply account-wide ceilings. Unit regression and full CI pending.
- [ ] Durable stop request, real start/deadline enforcement, private playback and replay, actual provider metering and billing remain outstanding. No provider activation.

## 2026-12-03 — Broadcast renewal safety
- [x] PR #343 deployed as 05a67e6; all five runtime services and production smoke verified.
- [x] PR #344 isolated last-seat HTTP regression passed (CI 47092663256), merged fc22e20. This test-only release does not require a separate VPS rollout.
- [ ] Transactional heartbeat and verify admission: stale sessions cannot bypass the current viewer limit; extend isolated HTTP regression. Full CI and production release remain pending.
- [ ] Real provider lifecycle, stop-intent persistence, stream-duration enforcement, signed media renewal, replay selection, metering and AI provider certification remain open.

## 2026-12-03 — Concurrent viewer acceptance
- [x] PR 343 exact main CI 47009628885, runtime 47009628806, durable preservation 47009820717 passed on 05a67e6.
- [ ] Add isolated HTTP last-seat race, same-viewer refresh, occupied-seat rejection and persisted unique viewer count to existing synthetic studio smoke. CI required; no production test accounts or provider calls.
- [ ] Real start/stop, signed playback renewal, recording selection, usage reconciliation and provider certification remain open.

## 2026-12-03 — Broadcast admission and provider isolation
- [x] PR 342 full PR CI and durable claim migration rehearsal passed; merged as ac97e38. Production still 737513e pending exact main release and storage gate.
- [ ] Atomic serializable synthetic viewer admission (current access and unique viewer capacity in the same snapshot), and fail-closed synthetic playback/studio isolation for all real provider claims. Full CI and concurrency acceptance required.
- [ ] Actual live enable/stop worker, signed provider playback/renewal, organizer reveal/rotation UI, recording selection, billing/metering and provider certification remain outstanding.

## 2026-12-03 — Stream owner credentials and migration rehearsal
- [ ] Internal disabled input credential read: separate certification gate, current owner and exact claim recheck, fixed RTMPS endpoint; no client route or live enable. Rehearse real migration against disposable QA database, including unknown/disabled state and restricted deletion.
- [ ] Full CI and subsequent verified release; storage headroom remains tight. Actual stream start/stop deadline enforcement, live/replay access and usage reconciliation are not certified.

## 2026-12-03 — Stream claims, media evidence, budget reservations and concierge fallback
- [ ] Durable one-per-broadcast provider claim, serializable owner-only reservation, unknown-result reconciliation, restrictive FK, additive migration. Unknown claims cannot retry or release reservations automatically.
- [ ] Internal private recording identity and ready-state observation; bounded short-lived provider playback token transport. Public playback and ingest remain disabled until integrated authorization, renewal and stop enforcement are verified.
- [ ] Text concierge catalogue fallback on disabled/unavailable model; no false AI label or private account lookup. Voice/model provider certification remains pending.
- [ ] Full CI, disposable DB rehearsal and storage gate; no live provider calls, payments, credentials or actual billing performed. Need owner credential reveal/rotation, actual ingest/live lifecycle, metering/stop worker, replay selection, signed playback UI/renewal and provider acceptance.

## 2026-12-03 — Cloudflare private input transport
- [x] Hubtel SMS hardening 737513e deployed; CI 47004540378, artifact 47004540485, durable preservation 47004769889 and production smoke passed. Hubtel configuration remains absent; no live send.
- [ ] Internal private disabled input provision/observe/disable transport and injected-fetch tests. No public route activation. Durable database operation ownership, reconciliation, signed playback, recording and provider certification pending.
- [ ] Storage retention: 42 GB historical runtime tree plus 6.8 GB evidence/artifacts; five older complete source-verified release sets have durable assets. No deletion; retain active and rollback. Require explicit deletion approval and exact recovery manifest before removing inactive releases.

## 2026-12-03 — Hubtel SMS transport follow-up
- [ ] Variety Groceries credential-boundary checks, actual outbound transport tests with injected fetch and exact message identity for delivery. Existing v1 request shape retained pending approved provider contract and handset UAT. No credentials copied or SMS sent. Full CI and deployment pending.

## 2026-12-03 — Latest verified release and next payment safety slice
- [x] PR 339 deployed as 1cfb1fd: main CI 46998936135, artifact 46998936042 and durable preservation 46999144026 passed. ISO country and private-state guards migrated after verified backup; all five services and public catalogue/speaker smoke passed. Physical browser and matching Android acceptance remain separate.
- [x] PR 337 consolidated and deployed as 9ee9025; service quotation selector, sandbox batch/refund observation and Cloudflare readiness. Live provider certification still pending.
- [ ] Keyed full recipient fingerprint, additive two-column migration, same-claim independent re-review, historical reconciliation retained, no live execution. Full CI, isolated migration rehearsal, release and provider acceptance required.

## 2026-12-02 — Service category/country choices and mobile web discovery
- [ ] Other category with separate custom text, normalization of known categories, private classification queue for unknown labels, ISO country selector searchable on web and native; outside Ghana remains private until jurisdiction enabled. Additive replacement of obsolete Ghana-only DB check; verify private-state invariant and backup before migration.
- [ ] Discover grid parity: two columns at ordinary phone widths, three/four on wider screens; aligned artwork, title, metadata and price. Verify responsive visual acceptance, full CI, deploy and matching APK.

## 2026-12-02 — Owner service enquiry feedback
- [ ] Web and native quotation selector: fetch only approved published enquiry-eligible services belonging to selected provider; service choice is an authoritative provider profile ID, separate from work description. Shared server eligibility at submission; private no-store endpoint; no arbitrary text or guessed services. No payment/booking behavior change or schema migration. Focused tests, full CI, runtime and matching APK deployment pending.

## 2026-12-02 — Consolidated release continuation
- [x] Speaker portfolio revision 9d448d0 deployed across all five services; 11 additive fields verified, public QA Learning Hub showcase published with four fictional contributors and agenda entries, zero ticket types. Exact PR tree verified in CI; main push KYC test encountered ECONNRESET and was rerun without changing the test. Matching Android APK awaits main CI.
- [ ] Consolidate PR 337 (service catalogue picker) and PR 336 (test settlement/refund inspection, historical payout admin, Stream readiness) over deployed speaker revision. Preserve all previous test coverage and provider execution gates.
- [ ] Exact merged CI, durable runtime preservation, deployment and public/native acceptance. Actual third-party split settlement, provider refunds, Stream lifecycle and SMS delivery remain externally uncertified.

## 2026-12-02 — Speaker and resource-person portfolio
- [x] Source: additive contributor fields, secure HTTPS links, explicit contact consent, public View details, web/native organizer editing, four fictional portraits and a separately scoped QA showcase fixture.
- [ ] Full CI, disposable database fixture rehearsal, release artifact verification, additive migration deployment, QA event activation and web/native visual acceptance. No real identity or financial activity in fixture.

## 2026-12-02 — Mandatory direct settlement
- [ ] Merge and deploy no-custody guards for legacy ticket collection and payout creation/approval/submission; retain historical reconciliation and development tests. Paystack is required for all eight third-party payment purposes. Hubtel is restricted to platform revenue and SMS.
- [ ] Complete direct split checkout and allocation/settlement/refund certification for event tickets, souvenirs, goods, services, digital products, paid access, voting and fundraising. Seller bank subaccounts and provider merchant approval required. Never substitute a platform wallet or manual redistribution.
- [ ] Update all organizer, seller, finance and mobile interfaces to explain provider settlement, remove legacy withdraw actions from production, and display independently verified settlement states.

## 2026-12-02 — External integration continuation
- [ ] Hubtel SMS: adapt Variety Groceries gateway acceptance and redirect safety; exact delivery states, validated identity and recipient, no silent truncation or raw provider error exposure. Full CI and deployment pending; real approved sender and handset acceptance still required.
- [ ] Port fee-aware Hubtel hosted checkout: pure initiation and collection evidence policy now checks session/reference identity, immutable amount, exact fee arithmetic and verified Ghana merchant binding. Read-only status transport now targets the documented merchant account endpoint. Durable merchant-attempt binding, provider execution routing, refund coverage, full CI and merchant UAT remain open; no live activation.
- [ ] Cloudflare: reuse iSusuPro's private configuration and independent-read design. DNS permissions do not establish account-level Stream capability; real stream lifecycle and signed playback remain required.
- [ ] AI provider configuration and genuine text/voice acceptance.
- Smile ID deferred by owner; manual identity review remains.

## 2026-12-02 — Paystack certification priority
- [ ] Reconcile fee-inclusive test receipts, signed notification compatibility, and independent amount evidence; run complete CI and rehearse additive migration in an isolated database before any deployment. No live collections or fulfillment.
- [ ] Obtain approved sandbox webhook configuration and verify a real test checkout, signed callback, independent collection receipt, allocation, settlement and refund evidence.

# Active execution checkpoint — 2026-12-01

## 2026-12-01 — Consolidated UX delivery evidence

- [x] Source refinement coverage: 81/81 native/web routes; PRs 320–327 and their integrated revision `dbf46836f597cfdfea93c3d2ae2a9d5013001f15`.
- [x] Main [CI](https://github.com/christianagbotah/ieventplux/actions/runs/46751802548) and [runtime artifact build](https://github.com/christianagbotah/ieventplux/actions/runs/46751802530) passed. Exact web, worker and realtime packages checksum-verified and activated; read-only production smoke passed (health, database, public discovery, OpenAPI, production payment simulator denied). No schema migration or real payment activation.
- [x] Matching [Android QA APK](https://github.com/christianagbotah/ieventplux/releases/tag/android-qa-dbf4683) published by [run 46753328617](https://github.com/christianagbotah/ieventplux/actions/runs/46753328617); live update endpoint advertises the same revision. This is a test-signed QA build, not a Google Play release.
- [ ] Per-route representative visual and interaction evidence, physical Android/iOS device acceptance, accessibility, camera/mic/call/push verification, and signed store release certification remain open. Source coverage and combined delivery do not certify individual routes or the full commercial launch.
- [ ] Runtime retention reconciliation: previous active service versions preserved for rollback; validate exact active/rollback manifest and recoverability before any destructive cleanup.


Continue unresolved financial, identity, marketplace and device acceptance gates in the module order. The historical checkpoints below are retained.

# Active execution checkpoint — 2026-11-30
This dated checkpoint supersedes stale delivery-status descriptions below without erasing historical evidence. The private operational backlog tracks the complete 18-module task matrix. Engineering, staging release, device acceptance and provider certification are separate gates.

- [x] #251 official app branding released in Android QA b47ed79; later APKs include it. #252 vacancy and #253 live/replay card alignment merged, main CI green; QA 68c4565 published and updater verified.
- [x] #254 following-feed account isolation and pagination deployed to staging, main CI green; matching native delivery follows combined release.
- [x] #255 event content visibility/calendar hardening deployed to staging; exact main CI/artifact verified.
- [x] #256 native/web offline check-in account scope and exact server acknowledgement, bounded batches and no silent queue eviction: merged 3dfb308, main CI/artifact green; web staged before matching Android build. Old unowned pending records are quarantined, not silently lost. Physical and encrypted-storage/signed-roster acceptance remains open.
- [x] #257 checkout financial invariants and finite promotion hold serialization merged 0e2947f after all branch checks passed; main CI and artifact staging delivery pending.
- [ ] #258 free RSVP concurrency, expired holds and current invitation validation: source implemented and synchronized; exact CI, delivery and device acceptance pending.
- [ ] P0 next financial slice: paid fulfilment/provider retry, partial and late confirmation, finite promotion redemption, ledger atomicity, refunds and reconciliation tests. No real payments activated.
- [ ] Complete remaining identity/privacy and full native/web route and visual parity, then event publishing, venue check-in, meetings/calls, live/creator, social, competitions, marketplace/merchandise, transport, notifications, admin/trust, AI, monetization, globalization and reliability in the private module order. Skip only documented external blockers and resume unblocked tasks.
- [ ] Audit historical PRs by unique requirements rather than blindly merging stale source; #117–121 transport stack merged; unique checkout safeguards recovered from #21. Do not treat overlapping PR titles as proof of equivalence.
- [ ] Final launch acceptance requires physical QR/device/call/push tests, signed iOS/Play release approval, provider sandbox settlement/delivery, offsite restore and security/load evidence. No production certification inferred from QA.
- [ ] Preserve runtime provenance, backup/recovery and rollback; no destructive storage cleanup without the applicable approval.

## Historical checkpoints (retained)
# Active execution order — 2026-11-30
- [ ] P1 exact private purchase notification destinations for creation, status, stock hold and checkout-review alerts on web/native; CI, release and device acceptance pending. Historical storefront alerts remain navigable.
This checkpoint supersedes older delivery-status notes below; retain historical notes as evidence. Source completion, staging release and physical/production certification are distinct.
- [x] P0 purchase request confirmation and exact private details (#241): CI/browser/authorization green, web deployed, latest Android QA 0fca2b3 published.
- [x] P0 Android release discovery (#242): complete bounded release pagination; main CI/artifact verified and staging updater advertises 0fca2b3.
- [x] P0 purchase request entrypoints (#243): CI rerun passed after transient KYC socket reset; merged ac0d16b, main CI 46434070094 and artifact 46434069778 passed. Deployment of combined latest release outstanding.
- [x] P0 paid promotion safety (#244): branch CI 46434016142 passed; merged a4e0942. Certified billing gate stays false, future ledger batches isolated, no real charge. Main deployment verification outstanding.
- [ ] P0 finish combined release and verify APK/updater, health and anonymous request denial.
- [ ] P1 purchase history pagination (#245): bounded 50-item pages, scoped cursor, older/newer/latest controls, foreign/malformed cursor and 52 equal-time synthetic rows. CI and release pending.
- [ ] P1 featured services (#238), reconciled with pagination and paid billing guard: source reconciliation and repeat migration rehearsal passed at 1b6f902, CI 46433449071. Still require authenticated lifecycle acceptance, visual review and staging migration/restore guard; no paid promotion.
- [ ] P1 review remaining old PRs for unique work versus superseded implementations; do not blindly merge historical source. Preserve all evidence.
- [ ] P1 continue native/web parity audit, notifications and media delivery, organizer and buyer/seller lifecycle. Record acceptance by vertical slice.
- [ ] P0 external launch gates: physical QR/device/call/push acceptance, signed iOS provisioning, offsite restore, provider sandbox and settlement certification, load tests. No live payment or unverified commercial fulfillment.
- [ ] Runtime retention: verify recoverability, active references and rollback set; separate destructive cleanup approval.

## 2026-11-30 — Android updater pagination
- [x] Fix release discovery: newest APK 0024cf4 was at position 21 in a repository with 114 releases. Fetch bounded complete pages (100 items, at most five pages), filter verified QA assets and select newest by publication date. Fail closed on incomplete scan; preserve existing cache, timeout, approved asset and repository checks. Verify unit tests and staging updater after deployment. Released: #242 merged 0fca2b3, main CI 46427470147, artifact 46427470054, APK 46428232402 and live updater verified.

## 2026-11-30 — purchase confirmation and exact request tracking
- [x] Separate submitted confirmation from empty cart on mobile and web. Direct View request details and All purchase requests buttons; no disabled checkout form after success. Released in #241, web 542c6a4 and Android 0fca2b3.
- [x] Private exact-ID request detail with buyer/store-owner authorization, no-store caching, immutable reviewed items and total, status and reference, stock/payment truth. History shortcuts in account/shop/cart. No payment activation or schema migration. Released in #241; exact buyer/seller and foreign access tests passed. Additional permanent web shortcuts #243 merged, deployment pending.
- [x] Initial CI found a missing button import and old success-copy assertion; corrected both. Existing isolated marketplace smoke now verifies exact buyer and seller reads, unrelated 404, anonymous 401, missing 404 and private-field exclusion. Verify revised CI and publish matching backend and APK.  Corrected; branch and main CI passed, matching web and APK published.

## 2026-11-30 — owner catalogue and live-search follow-up
- [ ] Native/web discovery product/service/jobs teaser title slots, pinned price/action baseline, compact native Host an event/My stores row, product and store directory cards; verify CI and physical font scaling.
- [x] Native/web message search: immediate local filtering, eligible connections after two characters, 250ms debounce, cancellation, clear/retry and privacy/rate limits. Released in 2566fa1; physical-device acceptance separately outstanding.
- [x] Jobs Android ba7387b uses a route missing from deployed 8aab512 web; STAGING fixed: fresh protected backup restored into an isolated local cluster, exact additive SQL rehearsed twice and applied; verified runtime ba7387b healthy, public jobs HTTP 200 empty list and owner list anonymous 401. Offsite recovery evidence remains a production launch gate. Staging remediation complete; production offsite recovery remains open.
- [ ] Marketplace and service directories now auto-search on typed input, maintain explicit location action, and reserve grid title/metadata slots. Mixed-title synthetic browser and emulator geometry checks plus partial contact matching smoke added. Featured-services integration and physical device acceptance remain open.

# 2026-11-30 — owner phone follow-up: equal cards and ticket QR
- [ ] Native/web event teasers: fixed height, two-line ellipsis, anchored footer, retain landscape small categories and comparison controls. Verify mixed title lengths and font scales. Mixed-title Android fixture and web footer geometry assertions added; old nav-parity expectation corrected.
- [ ] Ticket modal: full selectable signed payload, responsive scroll, high correction and four-module quiet zone on web, native high correction and padding, local event artwork centered at 12% with plain QR fallback. Never alter signed payload. Legacy cached web QR remains undecorated. Independent synthetic QR decoding added in GitHub CI; actual camera scan acceptance on representative devices still required before certifying decorated QR.
- [x] Six functional Create cards on native and mobile web. Use existing event check-in while reviewed job publication is still gated; no dead vacancy link. Mobile web Create tab replaces Reels tab; Reels remains accessible via Create and Discover. Released in 8aab512 and subsequent APK.
- [x] Verify branch CI, visual geometry, QR decode, publish exact APK and staging runtime. No migration or payment changes in this slice. Verified in #237; physical QR scanning remains outstanding.

# iEventPlux execution backlog

Maintain this file as the public, sanitized engineering checkpoint. Keep credentials, customer records, private infrastructure details and sensitive operational evidence outside GitHub. A merged feature is not equivalent to a deployed or accepted feature.

## 2026-11-30 — reviewed vacancies and Android delivery
- [x] Android QA 54eeb00 published (46370711523); public update endpoint verified. PR #236 exact CI 46372051412 and Android visual 46372051631 passed; merged 54ab1be; main CI 46377818529 passed and APK build 46378339041 dispatched.
- [x] PR #235 reviewed job publication: web owner/admin/public interfaces and native public directory and detail; only approved eligible jobs appear in homepage previews. Final branch CI, isolated database/HTTP authorization tests, abuse reporting, native publishing, migration rehearsal and release still required. Completed engineering and staging rollout ba7387b; no published real vacancies at verification.
- [ ] Promoted services remain separate; provider and payment gates unchanged.

## 2026-11-30 — owner phone acceptance follow-up
- [ ] Owner screenshots show legacy single-column storefront and mixed appearance. Published APK was still 8115338 at receipt; do not call source-only changes installed. Consolidated APK build 46369602340 succeeded; android-qa-b63138e published and update endpoint verified. Web catalogue runtime 1e2e7b0 deployed and active. Account follow-up CI initially failed on unsupported native-stack statusBarColor and strict test typing; corrected using React Native StatusBar and safe indexing. Android edge-to-edge physical acceptance remains open.
- [ ] Account shortcut grid: add working Group meetings as eighth tile. Preserve two-column standard and accessible reflow.
- [ ] Verify native emulator two-store geometry, header light/dark switching between Shop/Create and persisted theme across app restart. Global update notices, incoming call invitations and foreground activity overlays inherit central preference; Android status bar follows route chrome. Restart test changes the device system theme to light to prove persistence independently of system mode. Keep camera surfaces dark for visibility. Actual owner-device acceptance remains open.

## 2026-11-30 — integrated native catalogue and appearance checkpoint
- [x] #229 web meeting/form and mobile artwork parity merged at 981eb1d and deployed. #230 adaptive categories merged at 8115338, main CI 46363164609 and artifact 46363164698 passed, web runtime checksum and health verified, Android QA android-qa-8115338 published by 46363680904.
- [x] #231 integrated services/store/product grids, header sun/moon, chat/ticket appearance merged 1e2e7b0 after branch CI 46363457943, artifact 46363457948 and Android visual 46363457938 passed. Main combined build/deployment/APK still required.
- [x] #232 core appearance merged 0e98774; branch CI 46363055980 passed. #233 specialized forms merged b63138e after branch CI 46364033770 passed. Combined main acceptance still required.
- [ ] Media chrome and scanner screen appearance, source coverage for every non-immersive route; live meeting camera stays intentionally dark. Physical-device and authenticated contrast/interaction acceptance remain open. Do not treat source route coverage as certified visual parity.
- [ ] Next: complete integrated main CI and deploy/publish verified artifacts; authenticated physical UAT, jobs and promoted-service publication/moderation, live push/media/payment certification, load and retention review. No new live financial or provider execution gates enabled.

## 2026-11-30 — combined release verification
- [x] Android QA android-qa-61cee89 published after main CI and build 46345374287; update-discovery API confirms revision. Physical-device acceptance remains open.
- [x] PR #228 merged adf3c7e after all branch CI/artifact checks passed; main CI 46357127839 and runtime artifact 46357127955 require final deployment evidence.
- [x] Web meeting form parity: native HTML select fields, optional schedule and waiting-room switches; private default and server-side access checks retained.
- [ ] Correct mobile-browser artwork CSS and sticky filters; extend loopback visual fixtures for relative posters and public product/service teasers. Authenticated emulator meeting form remains an open gate.
- [ ] Jobs and promoted-service publication, moderation and physical-device acceptance remain outstanding.

## P0 — Phone feedback: adaptive category previews
- [ ] Native and responsive web share a one/two item landscape, three-or-more portrait rail policy based on available homepage preview count; zero items omit the section. Native reuses the approved search-result row without changing its visual design. Web search uses mobile landscape, desktop keeps existing cards, and web home gains matching category groups. Verify one/two/three fixtures, light/dark and physical phone layout.
- [ ] Preserve category See all and event navigation, comparison and real artwork.

## P0 — Bounded public homepage content
- [x] PR #227 merged 61cee89 after combined CI and Android native visual acceptance passed on fb9a11e. Main CI 46344949619; APK publication still requires verification.
- [ ] Server public product teasers: one bounded projection of published products from active, non-deleted stores, only active variants and public prices; native supports older deployment fallback. Verify endpoint after deployment.
- [ ] Web Discover: actual featured artwork slides, compact upcoming rail, creator/product/service teasers and exact product selection. Desktop/mobile browser acceptance required.
- [ ] Job posting/discovery and sponsored service eligibility still require dedicated publication, moderation and user-facing workflow. No invented listings.

## P0 — Physical phone feedback: content-first discovery and meeting form
- [ ] Native meeting form: replace meeting type/visibility action buttons with accessible selection fields; waiting room and optional scheduling use switches. Keep private default and existing authorization/media admission. Verify signed-in device at compact and large fonts.
- [ ] Discover: fixed search/filter/category controls; actual artwork carousel and approved video only while focused/visible; bounded event/category, creator, public product and approved provider teaser rails, compact search results. Resolve relative artwork against API origin, fallback on image errors.
- [ ] Jobs and promoted service feed require real public publication APIs and eligibility rules; do not fabricate jobs or promote unpublished providers. Continue web/mobile parity, public pagination and exact-detail navigation.
- [ ] Physical acceptance and combined Android release required; QA workflow screenshot count now matches three added dark frames.

## 2026-11-30 release checkpoint
- [x] Meeting density PR #224 merged at 76066ff after CI, isolated SFU media QA and unsigned iOS ReplayKit build passed. Physical Android/iOS media acceptance remains open.
- [x] Account/settings PR #225 merged at 37a8666; combined CI passed and Android QA release android-qa-37a8666 published.
- [x] QA namespace protection PR #226 merged at b115958 after CI/artifact checks; combined main CI 46332874901 passed and verified runtime candidate b115958 preserved.
- [x] Consolidated Android APK for b115958: workflow 46333383338 passed and published; superseded by later verified QA releases.
- [ ] Appearance phase 1: seven explicitly scoped routes, persisted system/light/dark preference; remaining screens retain light layout. Android acceptance must include dark surfaces and light fallback. No app-wide dark certification.
- [ ] Complete remaining device, provider, live delivery, payment and load certification gates. Do not use an unsigned iOS build or synthetic SFU test as evidence of physical-device readiness.

## P0 — Native visual reference (2026-11-29)
- [x] PR #222 merged at 27cad68 after green CI and Android fixture visual acceptance on e32ef70. PR #223 merged at 1fe8c0b, combined CI passed and Android QA android-qa-1fe8c0b published. PR #221 merged at 08840a6 after all CI and artifact checks passed. Combined release of #221/#222 remains pending.
- [ ] Review compact Discover and Create screens, two-column native navigation cards, lighter brand banners, semantic pastel SVG glyphs and simplified safe-area tab bar. Verify six routes, guest sign-in continuation, search/filter behavior, larger fonts and narrow phones; run mobile typecheck, unit tests and Android visual acceptance before APK promotion.
- [ ] Discover/Create Android fixture visual acceptance passed on d6c0017; previous mobile CI failed on obsolete mandatory dark-banner assertion. Revised regression now covers soft cards, reflow and actual route bindings. Feed, Live and Account source refinements added; combined CI and visual rerun required.
- [ ] PR #224 equal-width native meeting tiles and compact controls: isolated SFU media QA passed; test matcher typecheck corrected in fe65cd6, CI and unsigned iOS rerun pending.
- [ ] Separate native account settings workspace, compact profile image controls and shared forms/dialogs: candidate source changes, CI and device acceptance required. No app-wide dark-mode claim.
- [ ] Continue screen-by-screen native review: feed, profile, messages, calls, meetings, marketplace/cart/checkout, events, forms, alerts and settings. Preserve functional routes, accessible touch targets and existing payment gates; light/dark coverage and physical-device acceptance remain open.

## P0 — Compact platform layout (2026-11-29)
- [ ] Shared web and native compact sizing; default 36px desktop, 44px mobile touch targets, 48dp critical native confirmations. Verify browser viewport and native visual QA; audit remaining screen-specific hardcoded sizes. See [compact density implementation](COMPACT_PLATFORM_DENSITY_20261129.md).

## Checkpoint — 2026-11-27
- Baseline: ticket branding #169, shop verification #167 and mail relay/feedback #168 merged and staged; user confirmed email verification worked. External push delivery and real media acceptance remain separate.
- Runtime role preflight #166 merged; isolated regression verified normal application ownership, rejection of foreign-owned tables and superuser execution. Continue to use guard for each migration.
- Recurring event creation #164 and future series editing #165 merged; individual feature-branch CI and artifact checks passed. Combined main CI, artifact deployment and staging acceptance pending.
- Recurring event combined CI and runtime package passed; web deployed with API health checks, Android QA build pending installable release verification. Superseded #156/#157/#160 closed after source reconciliation.
- Live engagement #171, native engagement #173, award ballot integrity #174 and Android build catch-up #172 merged with feature-branch checks passing. Combined release and installable Android verification pending.
- Current: separate 30-minute marketplace stock hold pilot, atomic reserve/release/expiry, explicit gated UI and migration rehearsal. Do not enable before isolated regression, migration/worker deployment and staging acceptance. No order/payment settlement yet. Real-device push/calling and paid competitions remain pending.
- Keep marketplace checkout, settlement, awards voting, and provider integrations gated until their end-to-end acceptance tests pass.

- QA batch: removable fixture seed and acceptance matrix in `ops/qa/`; rehearsal and safety guard required before staging load. Payment, notification and cleanup isolation must pass. Pilot only after reviewed cleanup.

- Mobile creation parity: prioritize visible Create navigation, native organizer and seller workflows, catalogue creation, inventory and publication; physical-device UX acceptance required.

- Native Create workspace, registration, seller drafting/stock/publication and event sales/attendance screens merged in #179 with CI passing. Android install and physical-device UAT pending. Profile and media parity in progress; personal branding uses additive migration and authenticated owner upload.

- Android QA `android-qa-a6f5776` published after successful main CI; native Create, registration, organizer sales/attendees and seller workflows available for physical testing. #180 profile/media HTTP regression added; full web rerun pending after existing KYC smoke connection reset. #181 native organizer branding and artwork; #182 programme/lineup/PDF workspace. Current native seller payment preferences and bank review request only; live checkout remains gated. QA data import still blocked by credential provisioning.

### 2026-11-28 — profile release and mobile creation checkpoint
- [x] #180 profile branding CI rerun passed, runtime archive manifests verified, additive banner migration rehearsed and applied with role preflight before/after and successful backup; web/worker deployed from `e38ec91` release, public health and anonymous branding rejection passed.
- [x] #181 organization branding and event artwork merged; Android QA `android-qa-b0fa8eb` published after combined CI.
- [x] #182 programme/lineup/PDF workspace and #183 native seller payment settings merged after branch CI.
- [ ] Confirm combined main Android release and physical-device acceptance, including actual image picker, agenda date/time, PDF and email verification return.
- [ ] #184 gated checkout preparation: corrected CI variable collision, full regression and runtime package verification pending. Live payment and delivery remain gated.
- [ ] QA: automate isolated fixture verification; staging login credential provisioning and authenticated pilot acceptance remain blocked. No staging fixture load claimed.

### 2026-11-28 — checkout release checkpoint
- [x] #184 merged; full branch CI and three package checks passed. Web and worker deployed from the tree-identical candidate `7a6a082` after verified backup and additive migration with application role pre/postflight; public health and anonymous checkout rejection passed. Checkout and stock-hold feature flags remain gated.
- [x] #185 isolated QA fixture regression merged after CI passed. Actual staging fixture credential provisioning remains blocked; no seed load claimed.
- [x] Main CI for #182/#183 passed; Android QA `android-qa-f703022` published. Physical-device acceptance pending.
- [ ] Internal marketplace payment planning binds approved commission and settlement mapping to an active reviewed hold. No real payment, sandbox attempt, fulfillment or live settlement enabled; provider certification and authenticated staging acceptance remain necessary.

### 2026-11-28 — payment plan and inventory acceptance
- [x] #186 immutable payment plan merged after six successful CI checks; no public execution route or provider attempt.
- [x] Combined #184/#185 main CI passed and Android QA `android-qa-fe7a127` published.
- [ ] Verify simultaneous competing reservations, truthful expiry display, focused/foreground refresh and catalogue invalidation on both web and native.

### 2026-11-28 — inventory release reconciliation
- [x] #186 immutable plan combined main CI passed, verified web/worker packages deployed.
- [x] #187 competing-buyer regression, expiry display and realtime request refresh passed all six checks; tree-identical web/worker release activated and health/access checks passed. Android release and physical acceptance pending.
- [ ] Carry forward useful checkout readiness review from #176/#177 without overwriting current checkout drafts, payment plans or foreground refresh. Keep checkout disabled.

### 2026-11-28 — release and awards checkpoint
- [x] #188 read-only checkout readiness reconciliation merged after six CI checks; verified web/worker packages deployed, public health and anonymous review rejection passed. No payment activation.
- [x] #189 dedicated native email verification and account-scoped mutations merged after six checks.
- [x] #189 combined main CI passed; web and worker deployed, public health and unauthorized verification/resend checks passed; Android QA adf2871 published. Real-device verification return acceptance remains open.
- [x] #190 native awards management merged after branch CI; Android combined release and physical acceptance pending. Native awards management: structured category/nominee editor, free ballot lifecycle, private organizer totals, API authorization and native acceptance. Paid voting remains gated.

### 2026-11-28 — mobile device usability fixes
- [ ] Storefront hero compact (315 to 158 dp minimum, edge-to-edge cover, uncropped logo); verify with real supplied store and large text.
- [ ] Keep main tabs visible on detail/management pages; explicit exceptions for authentication, scanner and immersive live media.
- [ ] Shared animated native feedback dialogs: errors and information dismiss manually; success 2.8 seconds. Start with studio, store, purchase requests and meeting permissions; audit remaining legacy screens.
- [ ] Native camera permission refresh on focus/resume, local preview on grant, camera mount failure feedback, release preview on blur/background and before join; recheck permissions in LiveKit controls. Physical camera, microphone and two-device call acceptance still mandatory.

### 2026-11-28 — Android visual acceptance checkpoint
- [x] #188 checkout readiness and #189 verification combined main CI passed; verified web/worker runtime deployed, public health and unauthenticated verification/resend checks passed. Superseded #176/#177 closed with original history retained.
- [x] Signed Android QA dfa9ccc published with personal meetings; real-device email link return remains outstanding.
- [ ] Bring forward #128 isolated visual harness against current mobile navigation: 320dp, 390dp and 150% text, Discover/login/event/tickets/Create/register/verification screens. No live service data, account credentials or provider calls in the harness.

- [x] #191 merged after full combined CI and emulator acceptance. Android visual QA re-run against current native fixes: verify compact fixture storefront bounds, persistent tabs on detail screens, repeatable validation dialog at bottom of registration and emulator-only camera preview. Real phone camera and calls remain separate.

### Personal group meetings — 2026-11-28
- [x] #191 camera preview requires native onCameraReady, front/rear selection, startup timeout and diagnostics. Android emulator run 46175274290 passed 320dp, 390dp and 150% text; 30 screenshots and trees captured. Physical devices and live cross-platform media still require acceptance.
- [x] Android QA `android-qa-3d0e4b5` published after combined CI for #192/#193 (compact storefront, bottom navigation, camera lifecycle and feedback). Physical acceptance still pending.
- [x] Initial #194 release artifacts, web regression, mobile and production build succeeded; isolated migration passed and private admission smoke passed through signed grant verification. Correct SDK string-wire assertion for microphone-only grant and rerun full CI.
- [x] #194 independent user-owned voice/video rooms, public discovery and private one-use 24h links merged; eight CI checks passed. Any active account can host. Staging web/worker/realtime/guard packages deployed with additive migration, backup, role and public health checks; authenticated physical-media acceptance remains open.
- [x] Native Create and Live entry, browser hub, shared SFU video tiles, join permissions, host moderation and end for all implemented; branch CI passed; main Android release and device acceptance pending. No fixed participant cap; capacity is infrastructure-dependent.
- [x] #194/#195/#197 isolated migration and admission smoke, runtime archive verification and coordinated staging rollout completed. Apply additive migration twice in isolated database, full CI/API admission smoke with loopback fake media-control endpoint, checksum-verified SFU guard package and guard deployment. Enable IEVENTPLUX_PERSONAL_MEETINGS_ENABLED=true in both web and SFU guard only after migration and matching guard runtime are verified. Test two physical phones and browser cross-platform audio/video, ban/expiry/block/revocation, public visibility, expired invites, and voice-only grants before production certification.
- [x] #195 deployed: eight checks passed, migration, runtime health and unauthorized access verified. Physical notification delivery remains pending. Account-targeted invitation vertical slice: accepted private contacts, account-bound pending/accepted/declined/revoked records, 24-hour expiry, durable in-app alert, web/native invitation inbox and host management; isolated HTTP privacy and replay tests, additive migration, runtime deployment.
- [x] #196 merged, branch CI and source-light build passed; verified web release deployed and preserved. Lobby refresh on web and mobile: automatically reflect host start, revoke stale admission on denial, never auto-activate microphone/camera; verify combined CI and Android QA.
- [x] #197 merged and deployed: future local schedule, 1–12 weekly UTC rooms, duration, calendar .ics export, waiting-room approval on web/native and matching SFU guard. Eight CI checks, isolated migration/admission smoke, backup and runtime archive checks passed; staging health verified. Android QA 251d75b published; physical acceptance remains open.
- [ ] Android native screen sharing: Android system consent, foreground media-projection service, video-only permission, start/stop and remote track rendering; Android QA 251d75b published after main CI; real-device acceptance required. iOS publishing: #199 merged; unsigned macOS native build and embedded extension verified in run 46187498373. Opt-in ReplayKit native extension and consent control, Apple App Group provisioning and physical-device acceptance; do not enable default signed release until validated. Receiving screen shares already implemented.
- [ ] Native connection state/quality indicators and explicit fresh-admission rejoin implemented in #197. Real SFU CI run 46183616460 passed eight synthetic browser participants, two publishers, decoded video and audio subscriptions, fresh-token rejoin and cleanup. Controlled SDK signaling interruption CI run 46184065011 passed; PR #198 merged. Physical network loss and capacity testing remain separate.
- [ ] Full staging QA fixture population remains gated by authorized credential provisioning. Isolated fixture baseline regression and duplicate-load rejection already passed; staging load not performed. Do not inject login credentials or enable real payment/SMS/email; verify scoped cleanup after pilot rehearsal.

- [ ] Android native screen sharing: Android system consent, foreground media-projection service, video-only permission, start/stop and remote track rendering; build and real-device acceptance required. iOS publishing requires ReplayKit broadcast extension and signing; receiving screen shares already implemented.
- [ ] Native connection state/quality indicators and explicit fresh-admission rejoin implemented in #197. Real SFU CI run 46183616460 passed eight synthetic browser participants, two publishers, decoded video and audio subscriptions, fresh-token rejoin and cleanup. Controlled SDK signaling interruption regression and physical network loss/capacity testing remain separate.
- [ ] Full staging QA fixture population remains gated by authorized credential provisioning. Isolated fixture baseline regression and duplicate-load rejection already passed; staging load not performed. Do not inject login credentials or enable real payment/SMS/email; verify scoped cleanup after pilot rehearsal. CI-only rollback rehearsal #200 merged; run 46185066615 verified cross-boundary refusal, unrelated row and taxonomy preservation, rollback and fixture baseline. No live deletion.

- [x] #202 merged and web deployed from verified 262a2ff candidate; branch and main CI passed, local/public health and anonymous rejection checked, no schema or worker changes. Android QA 3121e86 published; physical link acceptance still pending. Native public meeting deep link and return-to-lobby: room IDs only, fresh server admission on focus and after sign-in, no private tokens in custom schemes; verify CI, native install and web release.

## P0 — Runtime and release reliability
- [ ] Run runtime role preflight as application role before and after schema changes; rehearse on disposable PostgreSQL first.
- [ ] Review additive migration order, role ownership, constraints, defaults, indexes, rollback compatibility; test twice.
- [ ] Verify fresh backup checksums and perform isolated restore drill; certify offsite recovery separately.
- [ ] Verify CI-generated web, worker, realtime artifacts, source commit and manifest; rehearse all services together against a disposable database.
- [ ] Verify feature flags, authentication, public routes, realtime authentication and worker queues; deploy runtime artifacts only, preserve previous verified rollback.
- [ ] Verify staging health and feature acceptance; record commit, CI runs, tests, deployment and rollback evidence.
- [ ] Audit obsolete release/worktree/cache inventory; preserve unpushed work and active/rollback artifacts; remove only verified recoverable inactive copies.

## P0 — Identity, social activity and messaging
- [ ] Email verification: clickable entry, single-use expiring token, resend throttling, success/error states, native deep links; test verified/unverified sessions and provider configuration.
- [ ] Profile: owner-only edit, avatar/banner uploads, validation, private data access, responsive web/native parity.
- [ ] Follow, ticket order, marketplace request and message alerts: durable transaction/outbox, deduplication, recipient access, unread/read state, reconnect, pagination and retention.
- [ ] Push: session-bound device registration, opt-in permissions, token rotation, retry/receipt handling, logout revocation, foreground/background behavior; verify real device delivery separately.
- [ ] Private messages: text, voice, image/PDF, delivery retry, reporting, blocking and authorization; test cross-account isolation.
- [ ] Calls: incoming invitation, accept/decline/expiry, media entitlement, camera/mic permission, reconnect and cleanup; real Android/iOS and browser tests before wider enablement.

## P1 — Event organizer and attendee lifecycle
- [ ] Review recurring draft series creation, edit-future scope, timezone/DST, conflict detection, ownership and paid/published event protection.
- [ ] Organizer event editor: agenda, speakers, artists, guests, files, media, location, capacity, ticket types, promotions and merchandise.
- [ ] Attendee discovery: location, dates, search/sort/filter, accessible cards, RSVP, waitlist, ticket purchase, QR admission and receipt access.
- [ ] Group meetings: SFU admission, screen sharing, device permissions, moderation, reconnect and load tests; avoid unvalidated capacity claims.
- [ ] Awards/competitions: eligibility, vote integrity, audit, payments where applicable, organizer reporting and moderation.

## P1 — Commerce and services
- [ ] Store onboarding, branding, catalog/variants/specs, inventory/stock ledger, search and geographic discovery; responsive seller/buyer views.
- [ ] Cart, checkout, payments, order tracking, receipt/QR collection, delivery, refunds, reconciliation and seller settlement.
- [ ] Provider integrations: isolated sandbox verification, signed callbacks, idempotency, currency/fee routing, reconciliation and live certification gates.
- [ ] Service enquiries, appointment booking, provider credentials and service areas; transport vehicle/driver/route/departure/charter workflows.
- [ ] Admin approval, access control, abuse reporting and audit trails; prevent unverified commercial fulfillment.

## P1 — Native and web experience
- [ ] Consistent navigation and design tokens; compact forms, accessible typography, responsive layouts, professional dialogs, empty/loading/error states.
- [ ] Replace unnecessary web redirects with genuine native screens; retain documented secure fallback only where required.
- [ ] Verify Android installation and signed update path, version discovery, network recovery, phone/tablet and accessibility layout.
- [ ] Verify iOS build/signing, notification and media permissions, device tests; do not claim App Store readiness without evidence.
- [ ] Web/mobile end-to-end tests covering each vertical slice; desktop browser responsiveness and keyboard navigation.

## P2 — Platform expansion and operations
- [ ] Social feed, creator clips/reels, livestreaming, audience polls, community interaction and moderation.
- [ ] AI assistance: graceful provider errors, safety/privacy boundaries, accessibility and cost limits.
- [ ] Admin analytics, organizer insights, financial reporting, platform configuration and audit exports.
- [ ] Security and privacy review, rate limits, authorization, encryption, data retention and disaster recovery.
- [ ] Performance/load testing, observability, deployment documentation, operator runbooks, user onboarding and launch acceptance.

## Definition of done
Implement database/API/web/native changes as applicable; run focused and regression tests, CI, artifact packaging and staging acceptance. Record evidence and remaining blockers; then immediately select the next actionable task. Never equate a source merge with a successful deployment or a pilot with production certification.

## P0 — GitHub-first runtime consolidation (2026-11-27)
- [x] Identify active application components, repository visibility and remote source references; initial public endpoint and local backup service checks passed.
- [ ] Complete inventory and provenance review of all obsolete checkouts, local branches, stashes, generated files and historical runtime packages; preserve reviewed work securely before deleting.
- [ ] Remove complete redundant worktrees with Git metadata cleanup under existing deployment locks; retain any service-referenced directories until runtime replacements are verified.
- [ ] Move monitor and meeting guard to independently packaged minimal runtime artifacts; preserve permanent app entry path and persistent state.
- [ ] Publish checksum-verified web, worker, realtime and supporting runtime artifacts through GitHub Actions/Releases; rehearse recovery and keep a compatible rollback set.
- [ ] Implement shared-lock-aware retention with active service and process reference checks, health gates, recoverability verification and private audit logs; never delete persistent state.
- [ ] Reconcile storage measurements, verify authentication/admin/API/database/jobs/integrations and backup restore; keep operational details in restricted evidence storage rather than this public repository.
- [ ] Resume seeded staging pilot verification after storage and deployment safety gates pass.

### 2026-11-28 checkpoint
- [x] Verify remote provenance for reviewed obsolete worktrees, remove complete redundant checkouts with Git metadata cleanup, and preserve a reviewed local-only ticketing commit in a recovery branch. Existing checkout-policy test stash is present in a remote branch.
- [x] Publish three checksum-verified web/worker/realtime recovery packages through the durable runtime-candidate workflow. Independently compare the previous complete runtime set against its GitHub archives; schema source comparison has no changes. This is archive recovery evidence, not a live rollback switch.
- [x] Add manifest-gated runtime retention and GitHub CI tests for path, archive, source checkout, unknown-content and reviewed asset safety. See [runtime retention runbook](RUNTIME_RETENTION.md).
- [ ] Complete first applied runtime retention pass and review held candidates; legacy full source tracing roots, copied SQLite fixtures and signing files require explicit provenance/data review. Never remove a referenced path.
- [ ] #205 merged; private retention proposal verified against live core services and earlier coherent durable rollback archives. Proposal-only; watched manifest not activated. Integrate separately after explicit operator review, preserving active and rollback sets and restricted evidence.
- [x] #204 SFU guard and monitor source-light archives preserved; monitor deployed and first live cycle app/worker/realtime/database UP; all nine branch checks, isolated recovery test and durable preservation passed.
- [ ] Legacy browser asset copy dependency remains open.
- [ ] Complete isolated rollback boot acceptance, offsite restore rehearsal and authenticated staging/pilot payment workflow checks. External provider credentials and certification remain separate gates.


### 2026-11-28 — Applied retention checkpoint (08:39 UTC)
- [x] Removed 52 obsolete registered worktrees with preserved Git provenance; 30 registered directories remain including the main checkout.
- [x] Verified 3,192 rollback archive files and published durable checksummed recovery packages; live rollback switch rehearsal is still outstanding.
- [x] Enabled the manifest-driven retention watcher; initial applied pass confirms seven obsolete runtime removals (1,865,129,984 allocated bytes, measured filesystem-free deltas totaling 1,762,111,488 bytes). Snapshot is not the final pass result.
- [ ] Complete the remaining candidate verification, reconcile legacy runtime references and source-bearing builds, and wire atomic retention-manifest refresh into the deployment controller after successful health verification and lock release.
- [ ] Independently review the provenance of previously tracked public upload assets; unknown runtime content remains protected. Complete authenticated application smoke tests and isolated backup/rollback restoration.


### 2026-11-28 — Extended storage audit checkpoint
- [x] Search root-level history, hidden and regular worktree roots, deployments, source/workspaces, archive and QA roots, runner workspaces, temporary directories, certificate roots and additional locations. Inspect repository remote metadata in addition to folder names.
- [x] Consolidate 17 historical root entries into restricted local operations history; preserve configuration and audit evidence rather than publishing it.
- [x] Remove a separate redundant Git clone, its 12 attached worktrees and two empty scratch directories after verifying source, local references and reflog recovery.
- [x] Remove 23 temporary deployment directories, including 16 checksum-verified duplicate runtime archives; preserve small deployment records privately. Combined newly removed allocation is 1,848,766,464 bytes before the separate legacy-checkout pass.
- [x] Complete first source-light runtime retention pass: 19 obsolete runtime releases removed, with active and coherent rollback copies preserved.
- [ ] Finish legacy source-bearing checkout review and remove only byte-recoverable copies without references, unknown media or signing material. Reconcile embedded rollback build copies and obsolete startup dependencies.
- [ ] Review remaining QA/browser profiles, generated native-project scratch trees, and disposable database provenance before removing them. Do not delete live databases, certificates, signing material, backups or evidence.
- [ ] Complete deployment-controller integration and authenticated staging, rollback and offsite restore tests; resume fixture-backed product pilot verification.

- [x] #206 merged and web deployed; nine CI checks, verified runtime and health passed. Native combined APK and device acceptance pending. Waiting room host alerts: one durable account-scoped notice for first pending admission, mute suppression and room-specific native notification routing; isolated integration/CI, deployment and device acceptance pending.

- [ ] Browser meeting account/admission fence: key live media by room, account and admission, abort late permission/token completions, no overlapping device tests, strip private invite query from copy-for-browser links. Verify combined web CI and release.

- [x] #208 personal meeting directory merged after nine passing engineering checks. Tree-identical verified candidate a130cec deployed; checksum, public asset equality, health and anonymous denial verified. Main CI and native physical acceptance remain pending.

### Personal meeting in-call host controls
- [ ] In-call share invitation, participant search and account-change media teardown; native regression and installable release verification required. No secret or media token in custom-scheme URLs.
- [ ] Retention refresh proposal generated and independently verified; watched manifest unchanged pending operator review.

### Compact live meeting workspace — 2026-11-29
- [ ] Bound web video tiles on phones and desktop; two-column mobile grid, non-clipping compact toolbar, compact waiting admission and host actions; stable participant/source identities, include unsubscribed publications, native clipping disabled. CI and real-device media continuity acceptance required. No participant capacity restriction added.

### Compact platform rollout — 2026-11-29
- [x] PRs #209–211 merged; combined web 814b888 deployed from verified CI package; merged main e0c550b CI passed. Android emulator visual QA on earlier 0a171b5 passed; newest combined APK in CI build 46211039123. Physical device and sustained remote media acceptance not yet certified.
- [ ] Compact custom native messaging, feed, live hub, notifications, services and meeting directory action rows; validate full CI and final APK. Continue screen-specific audit.

- [x] #212 compact social/service/meeting-directory pass merged after CI; combined QA APK e0c550b published and public update endpoint confirmed. This APK predates #212.
- [ ] Organizer and event details compact pass; retain 48dp ticket quantity controls, verify CI and native layout. Physical device acceptance pending.

- [ ] Owner follow-up: increase desktop meeting frame height modestly from 24 to 31dvh (max 280px), preserve mobile and control sizing; verify viewport CSS, CI and staging.

- [ ] Marketplace: explicit per-product/variant Add to cart on web and native, live cart count, view cart shortcut and remove action; preserve per-store draft, availability ceilings and authoritative quote. CI, staging and native release pending; live payment gates unchanged.

- [ ] Visible persistent cart + checkout UX: global cart icon and count, dedicated cart page, immediate add confirmation, per-store cart review modal, price/stock review, real non-binding purchase request submission and receipt. Native cart persistence and storefront review. CI and staged release required; payment and delivery remain gated.

- [x] #219 visible persistent cart merged and verified web runtime a1ab7e1 deployed; checkout review and non-binding purchase requests available; native APK pending.
- [ ] Cross-store buyer/seller activity, explicit request tracking and private bounded history API; CI and staging acceptance pending. Payment collection, confirmed order and delivery not enabled.

- [ ] Compact native Shop & discover and personal meeting lobby: prioritize discovery/join, combine related navigation, collapse contact invitations, fix themed waiting-room and seller text; validate Android visual acceptance and publish combined QA APK.

- [ ] Full route-by-route native and web UX audit and implementation, including shared components and per-route visual/workflow acceptance: [UX review register](UX_REVIEW_REGISTER.md). First pass: compact marketplace/meetings/services, settings and navigation; continue all remaining routes.

## Web mobile discovery parity — 2026-12-04

- [x] Audited the supplied Samsung mobile screenshot against native `mobile/src/screens/DiscoverScreen.tsx` and its `eventSectionLayout` policy.
- [x] Updated web homepage event preview sections to follow native behaviour: one or two events render as full-width landscape rows; larger sections render as horizontal swipe rails on phones.
- [x] Applied the same responsive preview behaviour to Live now, Featured, Coming up and category sections; desktop grid behaviour remains unchanged.
- [x] Added mobile horizontal overflow containment, scroll snapping, and hidden scrollbar styling without changing event data or navigation.
- [x] PR #363 merged as 6346f916; focused real-browser 1/2/3-item layout tests and exact-main CI passed. Physical 390px/Android viewport after deployment remains pending.
- [ ] Deploy the verified web release and confirm the live mobile page matches the native Discover screen.

## Web mobile discovery density follow-up — 2026-12-05
- [x] Compare native preview geometry (148dp width, 86dp artwork, 8dp gap) against the web rail and align phone CSS to those dimensions. Preserve desktop grid and full-width landscape rows.
- [x] Restore 44px comparison touch targets and prevent landscape metadata from being clipped by catalogue grid constraints.
- [x] PR #363 exact-head CI and source-light packaging passed; real-browser preview checks passed at 320/360/390/430/768/1440px. Main CI and packaging passed.
- [ ] Large-text/dark-theme preview-specific acceptance and physical-device validation remain pending. Production rollout is separate.

## Native organizer streaming controls — 2026-12-05
- [x] Implement private organization-scoped broadcast status panel and owner stop-request confirmation, including stale account fence for list and mutation, focus cleanup, error feedback and explicit refresh after uncertain outcomes.
- [x] Initial native stop panel PR head bb302be passed CI and packaging. Follow-up adds scheduling with all four access policies, paid/replay metadata and bounded capacity, strict acknowledgement checks, refresh after uncertain outcomes, focus recovery, shared native status policy tests, and web/native private list account fences.
- [ ] Run combined head CI and actual native visual/interaction acceptance. Advanced media controls remain in web studio. Provider disconnection must be independently verified. No provider activation.

## Global discovery readiness — 2026-12-05
- [x] Preserve event timezone, country, status, start date and actual ticket currencies on public discovery cards, including live homepage rows. Native cards distinguish country and city and mixed free/paid inventory; add isolated HTTP and native regression cases.
- [ ] Verify combined CI and deploy tested candidate. Keep viewer-local discovery date windows, explicit event timezone, and currency-specific price sorting; do not imply foreign-currency settlement is available.
- [ ] International rollout: review translated UI and RTL layouts, international account/phone validation, local accessibility and time-zone display, currency minor-unit ledger contract, country-specific payment and refund certification, privacy/legal requirements and staged regional pilots. Ghana payment certification does not authorize any other market.

## 2026-12-07 — Native order receipt navigation
- [ ] Payment/refund alerts and order history open exact authenticated receipt details, with account-switch fencing, explicit server status, refund status and retry. Source regression and exact CI/release acceptance pending. No payment or refund execution.

- [ ] Order history: private cursor paging, no-store, stale-account refusal, visible retry instead of misleading empty history, legacy compatibility and exact receipt authorization/52-record isolated HTTP acceptance. CI pending.

## 2026-12-07 — Marketplace request account isolation
- [ ] Storefront request history, cross-store activity and cart submission now carry the expected authenticated account; decisions, holds and checkout review/draft actions use the same scope. Currency-aware request activity. Isolated HTTP regressions added; full CI and release acceptance pending. Existing payment gates unchanged.

## 2026-12-07 — Service enquiry history
- [ ] Add private cursor paging and explicit older/newer/latest controls to web and native quotation history. Appointment choices use the currently viewed page. Scoped HTTP tests added; combined CI and release acceptance pending.

## 2026-12-07 — Private messaging connections
- [ ] Remove the 40-connection search truncation using scoped stable cursor paging on web and native. Retain social-connection eligibility, block exclusions and private field projection. Add isolated HTTP regression over 42 additional connected accounts and foreign cursor refusal. CI and deployed acceptance pending.

## 2026-12-07 — Charter plan lifecycle
- [ ] Keep all capped private drafts visible ahead of recent history, report truncated history, and resolve exact previously saved requests after their creation window expires without creating or resurrecting plans. Synthetic transport smoke covers 105 historical rows, foreign-account retry, cancellation and changed payload. Full CI and release acceptance pending. No booking/payment activation.

## 2026-12-07 — Native venue scanner lifecycle
- [ ] Scope scanner mounts to event and account, pause camera on background/blur, prevent conflicting scan/sync starts and preserve manual codes until a server response or durable offline enqueue. Reject stale-account queue reads and never use another event roster for advisory verdicts. Focused regression and physical venue UAT pending.

- [ ] Preserve all unreviewed native sync exceptions up to 500, persist evidence before removing pending scan IDs, deduplicate exact replay after interrupted storage writes, and require explicit review acknowledgement before further sync at the safety cap. Sign-out privacy policy retained. CI and physical venue acceptance pending.
