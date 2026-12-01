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
