/**
 * Mobile primary navigation mirrors the public web portal's six destinations.
 * Live remains discoverable in the top bar and discovery shortcut (as on web).
 */
export const MAIN_TABS = [
  { route: 'Discover', label: 'Discover', icon: 'compass' },
  { route: 'Following', label: 'Feed', icon: 'users' },
  { route: 'CreateHub', label: 'Create', icon: 'plus' },
  { route: 'Marketplace', label: 'Shop', icon: 'bag' },
  { route: 'MyTickets', label: 'Tickets', icon: 'ticket' },
  { route: 'Account', label: 'Account', icon: 'person' },
] as const
export type MainTabRoute = (typeof MAIN_TABS)[number]['route']
export function isMainTabRoute(route: string | undefined): route is MainTabRoute {
  return MAIN_TABS.some(tab => tab.route === route)
}
export function requiresAuthentication(route: MainTabRoute): boolean {
  return route === 'MyTickets' || route === 'Account'
}

// Keep primary navigation on normal screens, but not authentication, camera
// scanner or immersive media rooms where leaving has dedicated controls.
export function navigationSection(route:string|undefined):MainTabRoute|null{
 if(!route||['Login','Register','Checkin','NativeMeeting','Broadcast'].includes(route))return null
 if(isMainTabRoute(route))return route
 if(['MarketplaceStore','Services','ServiceEnquiries'].includes(route))return 'Marketplace'
 if(['SellerStudio','SellerProduct','SellerPaymentSettings','OrganizerStudio','CreateOrganizer','EventEditor','EventManagement','EventProgramme','OrganizerProfileEditor','AwardsStudio','PersonalMeetings','TransportCharterPlanner','TransportDriverRoster'].includes(route))return 'CreateHub'
 if(['Notifications','EditProfile','VerifyEmail','AccountSettings'].includes(route))return 'Account'
 if(['DirectMessages','Reels'].includes(route))return 'Following'
 if(['LiveHub','EventCompare','EventDetail','MeetingAccess','EventCommunity','EventNetwork','EventCompetitions'].includes(route))return 'Discover'
 return null
}
