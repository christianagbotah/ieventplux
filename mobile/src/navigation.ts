/**
 * Navigation types shared by App.tsx and every screen (avoids circular imports
 * between screens and the root component).
 */
import type { NativeStackScreenProps } from '@react-navigation/native-stack'

export type RootStackParamList = {
  /** Signed-out gate. Replaced (not pushed) after a successful login. */
  Login: {returnTo?:'CreateHub'|'OrganizerStudio'|'CreateOrganizer'|'SellerStudio'|'Services'|'Checkin'|'Account'|'MyTickets'|'VerifyEmail'|'PersonalMeetings'|'DirectMessages'|'Notifications'|'Marketplace'|'AccountSettings'|'JobStudio'|'PurchaseRequests'|'ServiceEnquiries';serviceProviderId?:string;meetingId?:string;purchaseRequestId?:string}|undefined
  /** Event discovery feed (GET /api/v1/discovery/home). */
  PersonalMeetings: {meetingId?:string}|undefined
  Discover: undefined
  EventCompare: undefined
  EventRecommendations: undefined
  EventPlanner: undefined
  Concierge: undefined
  Jobs: {id?:string}|undefined
  JobStudio: undefined
  LiveHub: undefined
  Following: undefined
  Reels: undefined
  Account: undefined
  AccountSettings: undefined
  VerifyEmail: undefined
  Notifications: undefined
  DirectMessages: {id?:string}|undefined
  OrganizerProfileEditor:{orgId:string;slug:string}
  EditProfile: undefined
  Register: undefined
  EventProgramme:{eventId:string;orgId:string}
  EventManagement:{eventId:string;orgId:string;initialTab?:'orders'}
  CreateHub: undefined
  SellerStudio: undefined
  SellerPaymentSettings:{slug:string}
  SellerProduct: {slug:string;productId?:string}
  OrganizerStudio: undefined
  CreatorReview:{orgId:string;orgName:string}
  PromotionOverview:{orgId:string}
  CreateOrganizer: undefined
  EventEditor: {orgId:string;eventId?:string}
  /** Event detail + checkout. Accepts the event id or slug. */
  EventDetail: { eventId: string }
  /** My tickets + order history. `orderRef` is set by the ieventplux://order/{ref}
   *  deep link (payment return) — the screen then surfaces a status banner and
   *  refreshes. The offline wallet (cached tickets + opened QR credentials)
   *  keeps the door credential alive without connectivity. */
  MyTickets: { orderRef?: string; receiptRef?:string; segment?: 'tickets'|'orders' } | undefined
  /** Venue check-in scanner. `eventId` comes from the event detail screen for
   *  staff (canManage) or is entered manually on the scanner itself. */
  Checkin: { eventId?: string } | undefined
  /** Broadcast viewer (live + replay). `broadcastId` comes from the Discover
   *  Live-now section; the event detail screen can also route here. */
  Broadcast: { broadcastId: string }
  /** Meeting access + native device permissions; video presently opens system browser. */
  MeetingAccess: { eventId: string }
  /** Real native event discussions, using the existing moderated comments API. */
  EventCommunity: { eventId: string; eventTitle: string; status: string; canManage: boolean }
  /** Private-by-default and consented native event attendee networking. */
  EventNetwork: { eventId: string; eventTitle: string }
  AwardsStudio: {eventId:string;eventTitle:string}
  EventCompetitions: { eventId: string; eventTitle: string }
  Services: undefined
  TransportCharterPlanner: undefined
  TransportDriverRoster: undefined
  ServiceEnquiries: {providerId?:string;providerName?:string} | undefined
  Marketplace: undefined
  PurchaseRequests: {id?:string}|undefined
  MarketplaceStore: { slug: string; cart?: boolean; productId?:string }
  /** Native LiveKit client in a custom development build only; token stays in RAM. */
  NativeMeeting: {
    meetingId: string
    serverUrl: string
    token: string
    microphone: boolean
    camera: boolean
    personal?: boolean
    waitingRoom?: boolean
    voiceOnly?: boolean
    host?: boolean
    title?: string
  }
}

export type LoginScreenProps = NativeStackScreenProps<RootStackParamList, 'Login'>
export type DiscoverScreenProps = NativeStackScreenProps<RootStackParamList, 'Discover'>
export type EventDetailScreenProps = NativeStackScreenProps<RootStackParamList, 'EventDetail'>
export type MyTicketsScreenProps = NativeStackScreenProps<RootStackParamList, 'MyTickets'>
export type CheckinScreenProps = NativeStackScreenProps<RootStackParamList, 'Checkin'>
export type BroadcastScreenProps = NativeStackScreenProps<RootStackParamList, 'Broadcast'>

export type MeetingAccessScreenProps = NativeStackScreenProps<RootStackParamList, 'MeetingAccess'>
export type NativeMeetingScreenProps = NativeStackScreenProps<RootStackParamList, 'NativeMeeting'>

export type EventCommunityScreenProps = NativeStackScreenProps<RootStackParamList, 'EventCommunity'>
export type EventNetworkScreenProps = NativeStackScreenProps<RootStackParamList, 'EventNetwork'>

export type EventCompetitionsScreenProps = NativeStackScreenProps<RootStackParamList, 'EventCompetitions'>

export type MarketplaceScreenProps = NativeStackScreenProps<RootStackParamList, 'Marketplace'>
export type MarketplaceStoreScreenProps = NativeStackScreenProps<RootStackParamList, 'MarketplaceStore'>

export type LiveHubScreenProps = NativeStackScreenProps<RootStackParamList, 'LiveHub'>
export type NotificationsScreenProps = NativeStackScreenProps<RootStackParamList, 'Notifications'>
export type AccountScreenProps = NativeStackScreenProps<RootStackParamList, 'Account'>

export type FollowingScreenProps = NativeStackScreenProps<RootStackParamList, 'Following'>
export type ReelsScreenProps = NativeStackScreenProps<RootStackParamList, 'Reels'>

export type OrganizerStudioScreenProps = NativeStackScreenProps<RootStackParamList, 'OrganizerStudio'>
export type EventEditorScreenProps = NativeStackScreenProps<RootStackParamList, 'EventEditor'>

export type CreateOrganizerScreenProps = NativeStackScreenProps<RootStackParamList, 'CreateOrganizer'>

export type CreateHubScreenProps=NativeStackScreenProps<RootStackParamList,'CreateHub'>
export type SellerStudioScreenProps=NativeStackScreenProps<RootStackParamList,'SellerStudio'>
export type SellerProductScreenProps=NativeStackScreenProps<RootStackParamList,'SellerProduct'>

export type RegisterScreenProps=NativeStackScreenProps<RootStackParamList,'Register'>
export type EventManagementScreenProps=NativeStackScreenProps<RootStackParamList,'EventManagement'>

export type EditProfileScreenProps=NativeStackScreenProps<RootStackParamList,'EditProfile'>

export type OrganizerProfileEditorScreenProps=NativeStackScreenProps<RootStackParamList,'OrganizerProfileEditor'>

export type EventProgrammeScreenProps=NativeStackScreenProps<RootStackParamList,'EventProgramme'>

export type SellerPaymentSettingsScreenProps=NativeStackScreenProps<RootStackParamList,'SellerPaymentSettings'>

export type VerifyEmailScreenProps=NativeStackScreenProps<RootStackParamList,'VerifyEmail'>

export type AwardsStudioScreenProps=NativeStackScreenProps<RootStackParamList,'AwardsStudio'>
