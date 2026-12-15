// Metro resolves static PNG assets at bundle time.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativeBrandLogo = require('./assets/brand/logo.png')
import PurchaseRequestsScreen from './src/screens/PurchaseRequestsScreen'
import JobStudioScreen from './src/screens/JobStudioScreen'
import JobsScreen from './src/screens/JobsScreen'
import {ThemeToggle} from './src/components/ThemeToggle'
import {AppearanceProvider,useAppearance,withDarkSurface} from './src/ui/AppearanceProvider'
import {supportsDarkSurface,darkSurface} from './src/lib/appearance-policy'
/**
 * iEventPlux mobile root — navigation container + native stack.
 *
 * Stack: Login → Discover → EventDetail / MyTickets / Checkin.
 * Header is styled emerald (#059669) per the brand theme (src/theme.ts).
 *
 * Deep links (scheme `ieventplux`, registered in app.json):
 *  - ieventplux://order/{reference} → MyTickets with an `orderRef` banner.
 *    This is the documented hosted-checkout return path; payment state itself
 *    is only ever confirmed server-side via provider callbacks.
 *
 * Native LiveKit is implemented in source for custom development builds.
 * This work has not passed physical-device certification; previously,
 * environment that produced it (no node_modules / lockfile are committed).
 * See mobile/README.md and mobile/docs/NATIVE_MODULES.md.
 */

import { ActivityIndicator, Image, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import { lazy, Suspense, useCallback, useState } from 'react'
import { NavigationContainer, DarkTheme, DefaultTheme, createNavigationContainerRef, type LinkingOptions } from '@react-navigation/native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { SessionProvider, useSession } from './src/store/session'
import { theme } from './src/theme'
import type { RootStackParamList, NativeMeetingScreenProps } from './src/navigation'
import LoginScreen from './src/screens/LoginScreen'
import DiscoverScreen from './src/screens/DiscoverScreen'
import LiveHubScreen from './src/screens/LiveHubScreen'
import FollowingScreen from './src/screens/FollowingScreen'
import ReelsScreen from './src/screens/ReelsScreen'
import AccountScreen from './src/screens/AccountScreen'
import AccountSettingsScreen from './src/screens/AccountSettingsScreen'
import VerifyEmailScreen from './src/screens/VerifyEmailScreen'
import NotificationsScreen from './src/screens/NotificationsScreen'
import DirectMessagesScreen from './src/screens/DirectMessagesScreen'
import ForegroundActivity from './src/components/ForegroundActivity'
import PushActivityBridge from './src/components/PushActivityBridge'
import IncomingCallInvitation from './src/components/IncomingCallInvitation'
import {activityDestination} from './src/lib/push-activity-policy'
import OrganizerProfileEditorScreen from './src/screens/OrganizerProfileEditorScreen'
import EditProfileScreen from './src/screens/EditProfileScreen'
import RegisterScreen from './src/screens/RegisterScreen'
import EventProgrammeScreen from './src/screens/EventProgrammeScreen'
import EventManagementScreen from './src/screens/EventManagementScreen'
import CreateHubScreen from './src/screens/CreateHubScreen'
import SellerStudioScreen from './src/screens/SellerStudioScreen'
import SellerPaymentSettingsScreen from './src/screens/SellerPaymentSettingsScreen'
import SellerProductScreen from './src/screens/SellerProductScreen'
import PromotionOverviewScreen from './src/screens/PromotionOverviewScreen'
import CreatorReviewScreen from './src/screens/CreatorReviewScreen'
import OrganizerStudioScreen from './src/screens/OrganizerStudioScreen'
import CreateOrganizerScreen from './src/screens/CreateOrganizerScreen'
import EventEditorScreen from './src/screens/EventEditorScreen'
import ConciergeScreen from './src/screens/ConciergeScreen'
import EventRecommendationsScreen from './src/screens/EventRecommendationsScreen'
import EventPlannerScreen from './src/screens/EventPlannerScreen'
import EventCompareScreen from './src/screens/EventCompareScreen'
import EventDetailScreen from './src/screens/EventDetailScreen'
import MyTicketsScreen from './src/screens/MyTicketsScreen'
import CheckinScreen from './src/screens/CheckinScreen'
import ColdCaptureScreen from './src/screens/ColdCaptureScreen'
import BroadcastScreen from './src/screens/BroadcastScreen'
import PersonalMeetingsScreen from './src/screens/PersonalMeetingsScreen'
import MeetingAccessScreen from './src/screens/MeetingAccessScreen'
import EventCommunityScreen from './src/screens/EventCommunityScreen'
import EventNetworkScreen from './src/screens/EventNetworkScreen'
import EventCompetitionsScreen from './src/screens/EventCompetitionsScreen'
import AwardsStudioScreen from './src/screens/AwardsStudioScreen'
import ServiceEnquiriesScreen from './src/screens/ServiceEnquiriesScreen'
import TransportCharterPlannerScreen from './src/screens/TransportCharterPlannerScreen'
import TransportDriverRosterScreen from './src/screens/TransportDriverRosterScreen'
import ServicesScreen from './src/screens/ServicesScreen'
import MarketplaceScreen from './src/screens/MarketplaceScreen'
import MarketplaceStoreScreen from './src/screens/MarketplaceStoreScreen'
import { AndroidUpdateNotice } from './src/components/AndroidUpdateNotice'
import { AppTabBar } from './src/components/AppTabBar'
import { navigationSection, requiresAuthentication, type MainTabRoute } from './src/lib/main-tabs'
import { AppBrand } from './src/components/AppBrand'

/**
 * Keep the native WebRTC module out of Expo Go startup. Expo Go has no LiveKit
 * native bindings and can still use QR scanning and the system-browser fallback.
 * The real room is loaded only after a user opts to join in a custom build.
 */
function NativeMeetingLoader(props: NativeMeetingScreenProps) {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return <View style={styles.splash}><Text style={styles.splashError}>
      Native video meetings require an iEventPlux development build. Return to
      Meeting access to use the browser meeting instead.
    </Text></View>
  }
  return <Suspense fallback={<View style={styles.splash}>
    <ActivityIndicator color={theme.colors.primary} />
    <Text style={styles.splashError}>Loading secure native meeting…</Text>
  </View>}><NativeMeeting {...props} /></Suspense>
}

const NativeMeeting = lazy(() => import('./src/screens/NativeMeetingRoom'))

const Stack = createNativeStackNavigator<RootStackParamList>()
const navigationRef = createNavigationContainerRef<RootStackParamList>()

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['ieventplux://'],
  config: {
    screens: {
      Discover: '',
      MyTickets: 'order/:orderRef',
      VerifyEmail: 'verify-email',
      PersonalMeetings: 'personal-meetings/:meetingId?',
    },
  },
}

const AdaptiveDiscover=withDarkSurface(DiscoverScreen)
const AdaptiveJobs=withDarkSurface(JobsScreen)
const AdaptiveJobStudio=withDarkSurface(JobStudioScreen)
const AdaptiveCreateHub=withDarkSurface(CreateHubScreen)
const AdaptiveFollowing=withDarkSurface(FollowingScreen)
const AdaptiveLiveHub=withDarkSurface(LiveHubScreen)
const AdaptiveNotifications=withDarkSurface(NotificationsScreen)
const AdaptiveAccount=withDarkSurface(AccountScreen)
const AdaptiveAccountSettings=withDarkSurface(AccountSettingsScreen)

const AdaptiveServices=withDarkSurface(ServicesScreen)
const AdaptiveServiceEnquiries=withDarkSurface(ServiceEnquiriesScreen)
const AdaptiveTransportCharterPlanner=withDarkSurface(TransportCharterPlannerScreen)
const AdaptiveTransportDriverRoster=withDarkSurface(TransportDriverRosterScreen)
const AdaptiveMarketplace=withDarkSurface(MarketplaceScreen)
const AdaptivePurchaseRequests=withDarkSurface(PurchaseRequestsScreen)

const AdaptiveLogin=withDarkSurface(LoginScreen)

const AdaptiveMarketplaceStore=withDarkSurface(MarketplaceStoreScreen)

const AdaptiveSellerStudio=withDarkSurface(SellerStudioScreen)

const AdaptiveDirectMessages=withDarkSurface(DirectMessagesScreen)
const AdaptiveMyTickets=withDarkSurface(MyTicketsScreen)

const AdaptivePersonalMeetings=withDarkSurface(PersonalMeetingsScreen)
const AdaptiveMeetingAccess=withDarkSurface(MeetingAccessScreen)
const AdaptiveConcierge=withDarkSurface(ConciergeScreen)
const AdaptiveEventRecommendations=withDarkSurface(EventRecommendationsScreen)
const AdaptiveEventPlanner=withDarkSurface(EventPlannerScreen)
const AdaptiveEventCompare=withDarkSurface(EventCompareScreen)
const AdaptiveEventDetail=withDarkSurface(EventDetailScreen)
const AdaptivePromotionOverview=withDarkSurface(PromotionOverviewScreen)
const AdaptiveCreatorReview=withDarkSurface(CreatorReviewScreen)
const AdaptiveOrganizerStudio=withDarkSurface(OrganizerStudioScreen)
const AdaptiveEditProfile=withDarkSurface(EditProfileScreen)
const AdaptiveRegister=withDarkSurface(RegisterScreen)

const AdaptiveAwardsStudio=withDarkSurface(AwardsStudioScreen)
const AdaptiveEventProgramme=withDarkSurface(EventProgrammeScreen)
const AdaptiveSellerPaymentSettings=withDarkSurface(SellerPaymentSettingsScreen)
const AdaptiveSellerProduct=withDarkSurface(SellerProductScreen)
const AdaptiveVerifyEmail=withDarkSurface(VerifyEmailScreen)
const AdaptiveOrganizerProfileEditor=withDarkSurface(OrganizerProfileEditorScreen)
const AdaptiveEventManagement=withDarkSurface(EventManagementScreen)
const AdaptiveEventCompetitions=withDarkSurface(EventCompetitionsScreen)
const AdaptiveEventNetwork=withDarkSurface(EventNetworkScreen)
const AdaptiveEventCommunity=withDarkSurface(EventCommunityScreen)
const AdaptiveEventEditor=withDarkSurface(EventEditorScreen)
const AdaptiveCreateOrganizer=withDarkSurface(CreateOrganizerScreen)

const AdaptiveCheckin=withDarkSurface(CheckinScreen)
const AdaptiveBroadcast=withDarkSurface(BroadcastScreen)
const AdaptiveReels=withDarkSurface(ReelsScreen)

function AppRoutes() {
  const {dark}=useAppearance()
  const { status, error, refresh, coldCaptureAllowed } = useSession()
  const [coldOpen,setColdOpen]=useState(false)

  // Session restore (cookie jar → GET /auth/me) happens before navigation mounts,
  // so initialRouteName is decided once, after the real session state is known.
  if (status === 'restoring') {
    return (
      <View style={[styles.splash,dark&&{backgroundColor:darkSurface.canvas}]}>
        <Image source={nativeBrandLogo} style={styles.splashLogo} resizeMode="contain" accessible={false}/>
        <Text style={[styles.splashBrand,dark&&{color:darkSurface.accent}]}>iEventPlux</Text>
        <ActivityIndicator color={dark?darkSurface.accent:theme.colors.primary} />
      </View>
    )
  }

  if (status === 'error') {
    if(coldOpen&&coldCaptureAllowed)return <ColdCaptureScreen onExit={()=>setColdOpen(false)}/>
    return (
      <View style={[styles.splash,dark&&{backgroundColor:darkSurface.canvas}]}>
        <Image source={nativeBrandLogo} style={styles.splashLogo} resizeMode="contain" accessible={false}/>
        <Text style={[styles.splashBrand,dark&&{color:darkSurface.accent}]}>iEventPlux</Text>
        <Text style={[styles.splashMessage,dark&&{color:darkSurface.muted}]}>We couldn't connect right now. Please check your internet and try again.</Text>
        <Pressable style={styles.retry} accessibilityRole="button" accessibilityLabel="Retry connection" onPress={() => void refresh()}><Text style={styles.retryText}>Try again</Text></Pressable>
        {coldCaptureAllowed&&<Pressable style={styles.retry} accessibilityRole="button" onPress={()=>setColdOpen(true)}><Text style={styles.retryText}>Open prepared offline scanner</Text></Pressable>}
      </View>
    )
  }

  return (
    <Stack.Navigator
      initialRouteName='Discover'
      screenOptions={({route})=>({
        headerStyle: { backgroundColor: dark&&supportsDarkSurface(route.name)?darkSurface.card:theme.colors.card },
        headerTintColor: dark&&supportsDarkSurface(route.name)?darkSurface.accent:theme.colors.primaryDark,
        headerShadowVisible: false,
        headerRight:()=> <ThemeToggle inverted={dark&&supportsDarkSurface(route.name)}/>,
        statusBarStyle: dark&&supportsDarkSurface(route.name)?'light':'dark',
        headerTitleStyle: { fontWeight: '800', color: dark&&supportsDarkSurface(route.name)?darkSurface.text:theme.colors.text, fontSize: 18 },
        contentStyle: { backgroundColor: dark&&supportsDarkSurface(route.name)?darkSurface.canvas:theme.colors.bg },
      })}
    >
      <Stack.Screen name="OrganizerProfileEditor" component={AdaptiveOrganizerProfileEditor} options={{title:'Organizer profile'}}/>
      <Stack.Screen name="EditProfile" component={AdaptiveEditProfile} options={{title:'Edit profile'}}/>
      <Stack.Screen name="Register" component={AdaptiveRegister} options={{title:'Create your account'}}/>
      <Stack.Screen name="EventProgramme" component={AdaptiveEventProgramme} options={{title:'Programme & lineup'}}/>
      <Stack.Screen name="EventManagement" component={AdaptiveEventManagement} options={{title:'Manage event'}}/>
      <Stack.Screen name="Login" component={AdaptiveLogin} options={{ title: 'Sign in', headerShown: false }} />
      <Stack.Screen name="JobStudio" component={AdaptiveJobStudio} options={{title:"Vacancy studio"}}/>
      <Stack.Screen name="Jobs" component={AdaptiveJobs} options={{title:"Jobs & opportunities"}}/>
      <Stack.Screen name="Discover" component={AdaptiveDiscover} options={{ headerTitle: () => <AppBrand inverted={dark}/> }} />
      <Stack.Screen name="LiveHub" component={AdaptiveLiveHub} options={{ title: 'Live now' }} />
      <Stack.Screen name="Following" component={AdaptiveFollowing} options={{ title: 'Following' }} />
      <Stack.Screen name="Reels" component={AdaptiveReels} options={{ title: 'Reels' }} />
      <Stack.Screen name="VerifyEmail" component={AdaptiveVerifyEmail} options={{title:'Verify email'}}/>
      <Stack.Screen name="Account" component={AdaptiveAccount} options={{ title: 'Your space' }} />
      <Stack.Screen name="AccountSettings" component={AdaptiveAccountSettings} options={{title:'Settings'}}/>
      <Stack.Screen name="Notifications" component={AdaptiveNotifications} options={{ title: 'Notifications' }} />
      <Stack.Screen name="DirectMessages" component={AdaptiveDirectMessages} options={{title:'Messages'}}/>
      <Stack.Screen name="CreateHub" component={AdaptiveCreateHub} options={{title:'Create & manage'}}/>
      <Stack.Screen name="SellerStudio" component={AdaptiveSellerStudio} options={{title:'Seller Studio'}}/>
      <Stack.Screen name="SellerPaymentSettings" component={AdaptiveSellerPaymentSettings} options={{title:'Payments & settlement'}}/>
      <Stack.Screen name="SellerProduct" component={AdaptiveSellerProduct} options={{title:'Add product'}}/>
      <Stack.Screen name="PromotionOverview" component={AdaptivePromotionOverview} options={{title:"Promotions"}}/>
      <Stack.Screen name="CreatorReview" component={AdaptiveCreatorReview} options={{title:'Creator media'}}/>
      <Stack.Screen name="OrganizerStudio" component={AdaptiveOrganizerStudio} options={{ title: 'Organizer Studio' }} />
      <Stack.Screen name="CreateOrganizer" component={AdaptiveCreateOrganizer} options={{ title: 'Create organizer profile' }} />
      <Stack.Screen name="EventEditor" component={AdaptiveEventEditor} options={{ title: 'Event editor' }} />
      <Stack.Screen name="Concierge" component={AdaptiveConcierge} options={{title:"Event concierge"}}/>
      <Stack.Screen name="EventRecommendations" component={AdaptiveEventRecommendations} options={{title:"Recommendations"}}/>
      <Stack.Screen name="EventPlanner" component={AdaptiveEventPlanner} options={{title:"Plan events"}}/>
      <Stack.Screen name="EventCompare" component={AdaptiveEventCompare} options={{title:"Compare events"}}/>
      <Stack.Screen name="EventDetail" component={AdaptiveEventDetail} options={{ title: 'Event' }} />
      <Stack.Screen name="MyTickets" component={AdaptiveMyTickets} options={{ title: 'My tickets' }} />
      <Stack.Screen name="Checkin" component={AdaptiveCheckin} options={{ title: 'Check-in scanner' }} />
      <Stack.Screen name="Broadcast" component={AdaptiveBroadcast} options={{ title: 'Live broadcast' }} />
      <Stack.Screen name="PersonalMeetings" component={AdaptivePersonalMeetings} options={{title:'Group meetings'}} />
      <Stack.Screen name="MeetingAccess" component={AdaptiveMeetingAccess} options={{ title: 'Meeting & device access' }} />
      <Stack.Screen name="EventCommunity" component={AdaptiveEventCommunity} options={{ title: 'Event conversations' }} />
      <Stack.Screen name="EventNetwork" component={AdaptiveEventNetwork} options={{ title: 'Meet attendees' }} />
      <Stack.Screen name="AwardsStudio" component={AdaptiveAwardsStudio} options={{title:'Awards studio'}}/>
      <Stack.Screen name="EventCompetitions" component={AdaptiveEventCompetitions} options={{ title: 'Awards & voting' }} />
      <Stack.Screen name="ServiceEnquiries" component={AdaptiveServiceEnquiries} options={{title:'Service enquiries'}}/>
      <Stack.Screen name="TransportCharterPlanner" component={AdaptiveTransportCharterPlanner} options={{title:'Group travel'}}/>
      <Stack.Screen name="TransportDriverRoster" component={AdaptiveTransportDriverRoster} options={{title:'Driver assignments'}}/>
      <Stack.Screen name="Services" component={AdaptiveServices} options={{ title: 'Local services' }} />
      <Stack.Screen name="PurchaseRequests" component={AdaptivePurchaseRequests} options={{title:"Purchase requests"}}/>
      <Stack.Screen name="Marketplace" component={AdaptiveMarketplace} options={{ title: 'Shop & discover' }} />
      <Stack.Screen name="MarketplaceStore" component={AdaptiveMarketplaceStore} options={{ title: 'Storefront' }} />
      <Stack.Screen name="NativeMeeting" component={NativeMeetingLoader} options={{ headerShown: false, gestureEnabled: false, statusBarStyle: 'light' }} />
    </Stack.Navigator>
  )
}

function AppNavigation() {
  const {dark}=useAppearance()
  const { status, user } = useSession()
  const [currentRoute, setCurrentRoute] = useState<string | undefined>()
  const [currentThread,setCurrentThread]=useState<string|undefined>()
  const syncRoute = () => {
    const route=navigationRef.getCurrentRoute()
    setCurrentRoute(route?.name)
    setCurrentThread(route?.name==='DirectMessages'?(route.params as RootStackParamList['DirectMessages'])?.id:undefined)
  }
  const openPushActivity=useCallback(()=>{
    if(navigationRef.isReady())navigationRef.navigate(activityDestination(status==='authenticated'))
  },[status])
  const section=navigationSection(currentRoute)
  const navigateTab = (route: MainTabRoute) => {
    if (!navigationRef.isReady() || navigationRef.getCurrentRoute()?.name === route) return
    if (status !== 'authenticated' && requiresAuthentication(route)) {
      navigationRef.navigate('Login',{returnTo:route==='MyTickets'?'MyTickets':'Account'})
      return
    }
    navigationRef.navigate(route)
  }
  const navTheme=dark?{...DarkTheme,colors:{...DarkTheme.colors,background:darkSurface.canvas,card:darkSurface.card,text:darkSurface.text,border:darkSurface.border,primary:darkSurface.accent}}:DefaultTheme
  return <NavigationContainer theme={navTheme} ref={navigationRef} linking={linking} onReady={syncRoute} onStateChange={syncRoute}>
    <View style={[styles.appContainer,dark&&{backgroundColor:darkSurface.canvas}]}>
      <StatusBar barStyle={dark||currentRoute==='NativeMeeting'?'light-content':'dark-content'} backgroundColor={currentRoute==='NativeMeeting'?'#091b24':dark?darkSurface.card:theme.colors.card}/>
      <AppRoutes />
      {status==='authenticated'&&user&&<IncomingCallInvitation key={user.id} userId={user.id} visible={!!currentRoute&&!['NativeMeeting','Broadcast','Login'].includes(currentRoute)} currentThread={currentThread} onAccepted={id=>{if(navigationRef.isReady())navigationRef.navigate('DirectMessages',{id})}}/>}
      <PushActivityBridge ready={!!currentRoute&&(status==='authenticated'||status==='anonymous')} userId={status==='authenticated'?user?.id:undefined} onOpen={openPushActivity}/>
      {status === 'authenticated' && user ? <ForegroundActivity key={user.id} userId={user.id}
        visible={currentRoute !== 'Notifications' && currentRoute !== 'NativeMeeting' && currentRoute !== 'Broadcast' && currentRoute !== 'Login'}
        onOpen={() => { if (navigationRef.isReady()) navigationRef.navigate('Notifications') }} /> : null}
      {(status === 'authenticated' || status === 'anonymous') && section ?
        <AppTabBar active={section} onSelect={navigateTab} dark={dark&&supportsDarkSurface(currentRoute)}/> : null}
      <AndroidUpdateNotice />
    </View>
  </NavigationContainer>
}

export default function App() {
  return <AppearanceProvider><SessionProvider><SafeAreaProvider><AppNavigation /></SafeAreaProvider></SessionProvider></AppearanceProvider>
}

const styles = StyleSheet.create({
  appContainer: { flex: 1, backgroundColor: theme.colors.bg },
  splash: { flex: 1, backgroundColor: theme.colors.bg, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl },
  splashLogo: { width: 104, height: 104, marginBottom: 14 },
  splashBrand: { fontSize: 28, fontWeight: '700', color: theme.colors.primary, marginBottom: theme.spacing.lg },
  splashError: { color: theme.colors.danger, fontSize: 12, textAlign: 'center' },
  splashMessage: { color: theme.colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: 12, lineHeight: 21 },
  retry: { marginTop: 20, backgroundColor: theme.colors.primary, paddingVertical: 13, paddingHorizontal: 30, borderRadius: 13 },
  retryText: { color: '#fff', fontWeight: '800' },
})
