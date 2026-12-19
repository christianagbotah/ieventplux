# Cross-platform UX/UI review register

This register tracks each native screen and web portal view. Scope is the existing application, not a redesign that removes functionality.

## Acceptance standard

- Prioritize one primary action; group related secondary controls in rows, wrap or stack at narrow widths and larger text sizes.
- Use compact, consistent spacing, readable typography, aligned cards and clear status hierarchy. Keep minimum 44dp/px touch targets on touch devices.
- Test light/dark contrast, 320/360/390/430px phones, tablets, desktop, large text, keyboard and screen-reader navigation.
- Preserve navigation, privacy, confirmations, API behavior, truthful payment availability and error/loading/empty states.
- A source review is not visual acceptance. Require CI, representative screenshots, relevant interaction checks and release evidence before marking a route complete.

## First implementation pass

Native: Shop & discover and personal meeting lobby (PR 320 merged; emulator workflow passed; updated APK pending); shared tab bar and Account settings in this change.
Web: Marketplace explore, Personal meetings, Service directory; shared voice assistant breakpoint and compact action row CSS.
Additional implementation: native Following, Notifications and Service enquiries, web Following. Direct messages and Account profile have parallel open feature PRs; review after integrating those changes. All routes below require individual visual and workflow review. Shared navigation changes apply broadly but do not certify individual screens.

## Native screens
- [ ] `mobile/src/screens/AccountScreen.tsx`
- [ ] `mobile/src/screens/AccountSettingsScreen.tsx`
- [ ] `mobile/src/screens/AwardsStudioScreen.tsx`
- [ ] `mobile/src/screens/BroadcastScreen.tsx`
- [ ] `mobile/src/screens/CheckinScreen.tsx`
- [ ] `mobile/src/screens/ColdCaptureScreen.tsx`
- [ ] `mobile/src/screens/ConciergeScreen.tsx`
- [ ] `mobile/src/screens/CreateHubScreen.tsx`
- [ ] `mobile/src/screens/CreateOrganizerScreen.tsx`
- [ ] `mobile/src/screens/CreatorReviewScreen.tsx`
- [ ] `mobile/src/screens/DirectMessagesScreen.tsx`
- [ ] `mobile/src/screens/DiscoverScreen.tsx`
- [ ] `mobile/src/screens/EditProfileScreen.tsx`
- [ ] `mobile/src/screens/EventCommunityScreen.tsx`
- [ ] `mobile/src/screens/EventCompareScreen.tsx`
- [ ] `mobile/src/screens/EventCompetitionsScreen.tsx`
- [ ] `mobile/src/screens/EventDetailScreen.tsx`
- [ ] `mobile/src/screens/EventEditorScreen.tsx`
- [ ] `mobile/src/screens/EventManagementScreen.tsx`
- [ ] `mobile/src/screens/EventNetworkScreen.tsx`
- [ ] `mobile/src/screens/EventPlannerScreen.tsx`
- [ ] `mobile/src/screens/EventProgrammeScreen.tsx`
- [ ] `mobile/src/screens/EventRecommendationsScreen.tsx`
- [ ] `mobile/src/screens/FollowingScreen.tsx`
- [ ] `mobile/src/screens/JobStudioScreen.tsx`
- [ ] `mobile/src/screens/JobsScreen.tsx`
- [ ] `mobile/src/screens/LiveHubScreen.tsx`
- [ ] `mobile/src/screens/LoginScreen.tsx`
- [ ] `mobile/src/screens/MarketplaceScreen.tsx`
- [ ] `mobile/src/screens/MarketplaceStoreScreen.tsx`
- [ ] `mobile/src/screens/MeetingAccessScreen.tsx`
- [ ] `mobile/src/screens/MyTicketsScreen.tsx`
- [ ] `mobile/src/screens/NativeMeetingRoom.tsx`
- [ ] `mobile/src/screens/NotificationsScreen.tsx`
- [ ] `mobile/src/screens/OrganizerProfileEditorScreen.tsx`
- [ ] `mobile/src/screens/OrganizerStudioScreen.tsx`
- [ ] `mobile/src/screens/PersonalMeetingsScreen.tsx`
- [ ] `mobile/src/screens/PromotionOverviewScreen.tsx`
- [ ] `mobile/src/screens/PurchaseRequestsScreen.tsx`
- [ ] `mobile/src/screens/ReelsScreen.tsx`
- [ ] `mobile/src/screens/RegisterScreen.tsx`
- [ ] `mobile/src/screens/SellerPaymentSettingsScreen.tsx`
- [ ] `mobile/src/screens/SellerProductScreen.tsx`
- [ ] `mobile/src/screens/SellerStudioScreen.tsx`
- [ ] `mobile/src/screens/ServiceEnquiriesScreen.tsx`
- [ ] `mobile/src/screens/ServicesScreen.tsx`
- [ ] `mobile/src/screens/TransportCharterPlannerScreen.tsx`
- [ ] `mobile/src/screens/TransportDriverRosterScreen.tsx`
- [ ] `mobile/src/screens/VerifyEmailScreen.tsx`

## Web portal views
- [ ] `src/portal/views/AdminConsole.tsx`
- [ ] `src/portal/views/AiStudio.tsx`
- [ ] `src/portal/views/AuthView.tsx`
- [ ] `src/portal/views/BroadcastView.tsx`
- [ ] `src/portal/views/ClaimTicket.tsx`
- [ ] `src/portal/views/CreateHub.tsx`
- [ ] `src/portal/views/CreateOrg.tsx`
- [ ] `src/portal/views/DirectMessages.tsx`
- [ ] `src/portal/views/Discover.tsx`
- [ ] `src/portal/views/EffectsStudio.tsx`
- [ ] `src/portal/views/EventCompareView.tsx`
- [ ] `src/portal/views/EventDetail.tsx`
- [ ] `src/portal/views/FollowingFeed.tsx`
- [ ] `src/portal/views/InviteRedeem.tsx`
- [ ] `src/portal/views/Jobs.tsx`
- [ ] `src/portal/views/LiveNow.tsx`
- [ ] `src/portal/views/MarketplaceCart.tsx`
- [ ] `src/portal/views/MarketplaceExplore.tsx`
- [ ] `src/portal/views/MarketplaceSellerStudio.tsx`
- [ ] `src/portal/views/MarketplaceStorefront.tsx`
- [ ] `src/portal/views/Me.tsx`
- [ ] `src/portal/views/MeetingSfuRoom.tsx`
- [ ] `src/portal/views/MeetingView.tsx`
- [ ] `src/portal/views/OrderView.tsx`
- [ ] `src/portal/views/OrgProfile.tsx`
- [ ] `src/portal/views/OrganizerWorkspace.tsx`
- [ ] `src/portal/views/PersonalMeetings.tsx`
- [ ] `src/portal/views/PurchaseRequests.tsx`
- [ ] `src/portal/views/Reels.tsx`
- [ ] `src/portal/views/ServiceDirectory.tsx`
- [ ] `src/portal/views/ServiceEnquiries.tsx`
- [ ] `src/portal/views/TransportCharterPlanner.tsx`
- [ ] `src/portal/views/TransportDriverRoster.tsx`
- [ ] `src/portal/views/VerifyEmail.tsx`

## Execution order

1. Shared shell, discover, marketplace, meetings, services, settings.
2. Feed, direct messaging, notifications, reels, live, account and profile.
3. Event details, tickets, cart, purchase requests, check-in and order status.
4. Creator, organizer, seller, jobs, transport and admin workspaces.
5. Remaining authentication, invite, verification, AI and specialized screens; cross-device visual acceptance and release.

### Commerce and ticket pass

Native purchase-request details and ticket wallet, web purchase-request details and cart updated. Marketplace 320px header failed the browser height budget (399px); scoped three-column action toolbar and single search row implemented without changing the 230px acceptance limit. Rerun required. No route marked visually accepted from source assertions alone.

### Event and profile pass

PR 321 merged after full engineering and responsive browser acceptance. Native event booking now precedes optional social/programme links, while live engagement remains above booking. Native profile image controls sit together in a compact section; web account header and profile form use less vertical space, and event details have a smaller hero and wrapping action row. Full visual/interaction acceptance for these changes is pending.

## Route-level evidence ledger (1 December 2026)

Every route has its own source-change history. The checkboxes above remain visual/interaction/release acceptance gates, NOT a count of changed files. PR references below do not imply merged or deployed.

| Route | Source change | Visual and interaction acceptance |
|---|---|---|
| `mobile/src/screens/AccountScreen.tsx` | this source pass | Pending complete route evidence |
| `mobile/src/screens/AccountSettingsScreen.tsx` | 321 | Pending complete route evidence |
| `mobile/src/screens/AwardsStudioScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/BroadcastScreen.tsx` | 324 | Pending complete route evidence |
| `mobile/src/screens/CheckinScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/ColdCaptureScreen.tsx` | 476 | Pending physical biometric, offline interaction, visual and accessibility evidence |
| `mobile/src/screens/ConciergeScreen.tsx` | 325 | Pending complete route evidence |
| `mobile/src/screens/CreateHubScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/CreateOrganizerScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/CreatorReviewScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/DirectMessagesScreen.tsx` | 324 | Pending complete route evidence |
| `mobile/src/screens/DiscoverScreen.tsx` | this source pass | Pending complete route evidence |
| `mobile/src/screens/EditProfileScreen.tsx` | 322 | Pending complete route evidence |
| `mobile/src/screens/EventCommunityScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/EventCompareScreen.tsx` | this source pass | Pending complete route evidence |
| `mobile/src/screens/EventCompetitionsScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/EventDetailScreen.tsx` | 322 | Pending complete route evidence |
| `mobile/src/screens/EventEditorScreen.tsx` | 324 | Pending complete route evidence |
| `mobile/src/screens/EventManagementScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/EventNetworkScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/EventPlannerScreen.tsx` | 325 | Pending complete route evidence |
| `mobile/src/screens/EventProgrammeScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/EventRecommendationsScreen.tsx` | 325 | Pending complete route evidence |
| `mobile/src/screens/FollowingScreen.tsx` | 321 | Pending complete route evidence |
| `mobile/src/screens/JobStudioScreen.tsx` | 324 | Pending complete route evidence |
| `mobile/src/screens/JobsScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/LiveHubScreen.tsx` | 325 | Pending complete route evidence |
| `mobile/src/screens/LoginScreen.tsx` | this source pass | Pending complete route evidence |
| `mobile/src/screens/MarketplaceScreen.tsx` | 320 | Pending complete route evidence |
| `mobile/src/screens/MarketplaceStoreScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/MeetingAccessScreen.tsx` | this source pass | Pending complete route evidence |
| `mobile/src/screens/MyTicketsScreen.tsx` | 321 | Pending complete route evidence |
| `mobile/src/screens/NativeMeetingRoom.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/NotificationsScreen.tsx` | 321 | Pending complete route evidence |
| `mobile/src/screens/OrganizerProfileEditorScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/OrganizerStudioScreen.tsx` | 323 | Pending complete route evidence |
| `mobile/src/screens/PersonalMeetingsScreen.tsx` | 320 | Pending complete route evidence |
| `mobile/src/screens/PromotionOverviewScreen.tsx` | 316 reconciliation | Pending complete route evidence |
| `mobile/src/screens/PurchaseRequestsScreen.tsx` | 321 | Pending complete route evidence |
| `mobile/src/screens/ReelsScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/RegisterScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/SellerPaymentSettingsScreen.tsx` | 323 | Pending complete route evidence |
| `mobile/src/screens/SellerProductScreen.tsx` | 323 | Pending complete route evidence |
| `mobile/src/screens/SellerStudioScreen.tsx` | 323 | Pending complete route evidence |
| `mobile/src/screens/ServiceEnquiriesScreen.tsx` | 321 | Pending complete route evidence |
| `mobile/src/screens/ServicesScreen.tsx` | 326 | Pending complete route evidence |
| `mobile/src/screens/TransportCharterPlannerScreen.tsx` | 324 | Pending complete route evidence |
| `mobile/src/screens/TransportDriverRosterScreen.tsx` | 324 | Pending complete route evidence |
| `mobile/src/screens/VerifyEmailScreen.tsx` | 325 | Pending complete route evidence |
| `src/portal/views/AdminConsole.tsx` | 324 | Pending complete route evidence |
| `src/portal/views/AiStudio.tsx` | this source pass | Pending complete route evidence |
| `src/portal/views/AuthView.tsx` | 324 | Pending complete route evidence |
| `src/portal/views/BroadcastView.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/ClaimTicket.tsx` | this source pass | Pending complete route evidence |
| `src/portal/views/CreateHub.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/CreateOrg.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/DirectMessages.tsx` | 324 | Pending complete route evidence |
| `src/portal/views/Discover.tsx` | this source pass | Pending complete route evidence |
| `src/portal/views/EffectsStudio.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/EventCompareView.tsx` | 325 | Pending complete route evidence |
| `src/portal/views/EventDetail.tsx` | 322 | Pending complete route evidence |
| `src/portal/views/FollowingFeed.tsx` | 321 | Pending complete route evidence |
| `src/portal/views/InviteRedeem.tsx` | this source pass | Pending complete route evidence |
| `src/portal/views/Jobs.tsx` | 324 | Pending complete route evidence |
| `src/portal/views/LiveNow.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/MarketplaceCart.tsx` | 321 | Pending complete route evidence |
| `src/portal/views/MarketplaceExplore.tsx` | 321 | Pending complete route evidence |
| `src/portal/views/MarketplaceSellerStudio.tsx` | 323 | Pending complete route evidence |
| `src/portal/views/MarketplaceStorefront.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/Me.tsx` | 322 | Pending complete route evidence |
| `src/portal/views/MeetingSfuRoom.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/MeetingView.tsx` | this source pass | Pending complete route evidence |
| `src/portal/views/OrderView.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/OrgProfile.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/OrganizerWorkspace.tsx` | this source pass | Pending complete route evidence |
| `src/portal/views/PersonalMeetings.tsx` | 321 | Pending complete route evidence |
| `src/portal/views/PurchaseRequests.tsx` | 321 | Pending complete route evidence |
| `src/portal/views/Reels.tsx` | 326 | Pending complete route evidence |
| `src/portal/views/ServiceDirectory.tsx` | 321 | Pending complete route evidence |
| `src/portal/views/ServiceEnquiries.tsx` | 325 | Pending complete route evidence |
| `src/portal/views/TransportCharterPlanner.tsx` | 324 | Pending complete route evidence |
| `src/portal/views/TransportDriverRoster.tsx` | 324 | Pending complete route evidence |
| `src/portal/views/VerifyEmail.tsx` | 325 | Pending complete route evidence |

Source coverage: 82/82 routes (including the new promotion history screen; its release remains pending). The combined revision has been released (see dated evidence below). Existing browser and Android suites cover representative routes only; their successful runs do not certify every state, screen-reader behavior or iOS hardware. No individual route checkbox was closed without the required evidence.


## 2026-12-01 — Consolidated UX delivery evidence

- [x] Source refinement coverage: 81/81 native/web routes; PRs 320–327 and their integrated revision `dbf46836f597cfdfea93c3d2ae2a9d5013001f15`.
- [x] Main [CI](https://github.com/christianagbotah/ieventplux/actions/runs/46751802548) and [runtime artifact build](https://github.com/christianagbotah/ieventplux/actions/runs/46751802530) passed. Exact web, worker and realtime packages checksum-verified and activated; read-only production smoke passed (health, database, public discovery, OpenAPI, production payment simulator denied). No schema migration or real payment activation.
- [x] Matching [Android QA APK](https://github.com/christianagbotah/ieventplux/releases/tag/android-qa-dbf4683) published by [run 46753328617](https://github.com/christianagbotah/ieventplux/actions/runs/46753328617); live update endpoint advertises the same revision. This is a test-signed QA build, not a Google Play release.
- [ ] Per-route representative visual and interaction evidence, physical Android/iOS device acceptance, accessibility, camera/mic/call/push verification, and signed store release certification remain open. Source coverage and combined delivery do not certify individual routes or the full commercial launch.
- [ ] Runtime retention reconciliation: previous active service versions preserved for rollback; validate exact active/rollback manifest and recoverability before any destructive cleanup.

## 2026-12-06 — Premium redesign acceptance evidence

Integrated source revision: `22f7cfd8f8d95081260f8430989bb5b335c78539`.
This is a source integration checkpoint, not a production activation receipt.

| Scope | Verified evidence | Remaining acceptance |
|---|---|---|
| Public routes and desktop header | [PR 382](https://github.com/christianagbotah/ieventplux/pull/382): 52/52 route, viewport, theme and enlarged-text checks across 13 guest routes | Additional screen states and assistive technology |
| Cart | Exact candidate `38c936a4`: 15/15 isolated synthetic browser checks, no checkout or provider calls | Real device and authorized provider-managed purchase |
| Organizer and admin workspaces | [PR 384](https://github.com/christianagbotah/ieventplux/pull/384): 8/8 authenticated browser checks | Remaining specialist tabs, permissions and interaction states |
| Careers | Exact built main `2c78c6e1`: 10/10 isolated browser checks (pagination retry, duplicate prevention, four widths, themes and equal-height cards), zero browser exceptions | Native interaction and physical devices |
| Administration recovery | [CI 47700463552](https://github.com/christianagbotah/ieventplux/actions/runs/47700463552): ADMIN_READ_RECOVERY_PASS, 52/52 guest and 8/8 workspace checks; marketplace smoke passed after honoring real 429 Retry-After | Integrated revision and broader error-state coverage |
| Vacancy studio | [CI 47700428278](https://github.com/christianagbotah/ieventplux/actions/runs/47700428278) and [Android 47700428285](https://github.com/christianagbotah/ieventplux/actions/runs/47700428285): all engineering checks, APK build and Android 16 emulator launch passed | Actual native vacancy submission interaction and physical-device testing |
| Published QA Android | [android-qa-3865b79](https://github.com/christianagbotah/ieventplux/releases/tag/android-qa-3865b79), [run 47699534724](https://github.com/christianagbotah/ieventplux/actions/runs/47699534724), successful build/install/launch/publish | Exact latest integrated QA release, physical Android, iOS, Windows and store signing |

- Previous consolidated CI [47698908395](https://github.com/christianagbotah/ieventplux/actions/runs/47698908395) passed all four engineering jobs. Latest integrated revision requires its own green CI and runtime artifacts.
- Isolated earlier candidate boot, backup and browser rehearsals do not certify the newer runtime. Production remained on `89ba17ac` at the last observed cutover check; durable live event and personal meeting records were nonzero despite zero realtime connections. Host closure and fresh activity checks are required, not forced database changes.
- Route-level full acceptance checkboxes remain open wherever required evidence is missing. Emulator launch is not hardware acceptance; provider credentials or successful connectivity do not certify financial settlement.
- Independent reviewer service reported trial expired; its skipped review is not independent approval.
