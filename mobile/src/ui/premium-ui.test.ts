import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {JsxEmit,transpileModule} from 'typescript'

const screen=(name:string)=>readFileSync(new URL(`../screens/${name}.tsx`,import.meta.url),'utf8')
const components=readFileSync(new URL('./PremiumUI.tsx',import.meta.url),'utf8')

test('shared React Native visual system is image-free, scalable, and genuinely native',()=>{
  expect(components).toContain('react-native-svg')
  expect(components).toContain('PremiumBackdrop')
  expect(components).toContain('SectionHeading')
  expect(components).toContain('TileGlyph')
  expect(components).toContain('SurfaceCard')
  expect(components).not.toContain('WebView')
  expect(components).not.toContain('https://')
})
test('high traffic native screens use the same hero art and typography system',()=>{
  for(const name of ['LoginScreen','AccountScreen','MarketplaceScreen',
    'MyTicketsScreen','OrganizerStudioScreen','EventEditorScreen','CreateOrganizerScreen']){
    expect(screen(name)).toContain('PremiumBackdrop')
  }
})
test('compact seller operation headers use shared native studio surfaces instead of decorative heroes',()=>{
 for(const name of ['SellerStudioScreen','SellerProductScreen','SellerPaymentSettingsScreen']){
  const code=screen(name)
  expect(code).toContain('useAdaptiveStyles(studioStyles)')
  expect(code).toContain('style={[s.card,{padding:10,gap:3}]}')
  expect(code).not.toContain('PremiumBackdrop')
  expect(code).not.toContain('WebView')
 }
})
test('lightweight discovery and creator screens use native soft cards with accessible reflow',()=>{
 const discover=screen('DiscoverScreen'),create=screen('CreateHubScreen')
 for(const code of [discover,create]){
   expect(code).toContain('TileGlyph')
   expect(code).toContain('mobileDesign')
   expect(code).toContain('fontScale')
   expect(code).not.toContain('WebView')
 }
 expect(discover).toContain('styles.referenceEvent')
 expect(discover).toContain('LinearGradient')
 expect(discover).toContain('DiscoveryArtwork')
 expect(discover).toContain('heroBounds.current')
 expect(discover).toContain('b.height*.6')
 expect(create).toContain('PremiumBackdrop mode="midnight"')
 expect(discover).toContain("width < 340 || fontScale > 1.25")
 expect(discover).toContain("shortcutFull:{width:'100%'}")
 expect(discover).toContain("shortcutCard:{width:'48.5%'")
 for(const route of ['PersonalMeetings','LiveHub','Marketplace','DirectMessages','CreateHub','Reels'])
   expect(discover).toContain("navigation.navigate('"+route+"'")
 expect(discover).toContain("returnTo:'PersonalMeetings'")
 expect(discover).toContain("returnTo:'SellerStudio'")
 expect(create).toContain("full:{width:'100%'}")
})
test('mobile creator journey remains native, and account labels web-only tools honestly',()=>{
  const discover=screen('DiscoverScreen')
  expect(discover).toContain("navigation.navigate(status === 'authenticated' ? 'OrganizerStudio' : 'Login')")
  const account=screen('AccountScreen')
  expect(account).toContain('web?<LabelPill label="WEB"')
  const nav=readFileSync(new URL('../components/AppTabBar.tsx',import.meta.url),'utf8')
  expect(nav).toContain('useSafeAreaInsets')
  expect(nav).toContain('MAIN_TABS.map')
})

test('native seller workflow exposes creation, publication and stock without embedded web',()=>{
 const hub=screen('CreateHubScreen'),studio=screen('SellerStudioScreen'),product=screen('SellerProductScreen'),store=screen('MarketplaceStoreScreen')
 for(const route of ['OrganizerStudio','CreateOrganizer','SellerStudio','Services'])expect(hub).toContain(route)
 expect(studio).toContain('api.marketplace.createStore')
 expect(product).toContain('api.marketplace.createProduct')
 expect(store).toContain('api.marketplace.adjustStock')
 expect(store).toContain('api.marketplace.publishProduct')
 expect(store).toContain('api.marketplace.updateStore')
 for(const content of [hub,studio,product])expect(content).not.toContain('WebView')
})

test('native registration and organizer operations use existing server endpoints',()=>{expect(screen('RegisterScreen')).toContain('api.auth.register');const manage=screen('EventManagementScreen');for(const action of ['eventStats','eventOrders','eventAttendees','createTicketType','publishEvent'])expect(manage).toContain('api.organizer.'+action);expect(manage).not.toContain('WebView')})

test('native profile and storefront image workflows use authenticated API endpoints',()=>{const profile=screen('EditProfileScreen');expect(profile).toContain('api.auth.uploadProfileImage');expect(profile).toContain('expectedUserId');expect(profile).toContain('api.auth.updateProfile');expect(screen('MarketplaceStoreScreen')).toContain('api.marketplace.uploadImage');const product=screen('SellerProductScreen');expect(product).toContain('parseSellerVariants');expect(product).toContain('api.marketplace.uploadImage');expect(product).toContain('specifications:specs')})

test('native organizer artwork and profile operations stay in app',()=>{const org=screen('OrganizerProfileEditorScreen');expect(org).toContain('api.organizer.uploadBranding');expect(org).toContain('api.organizer.updateProfile');expect(org).toContain('result.canEdit');expect(screen('EventManagementScreen')).toContain('api.organizer.uploadEventArtwork');expect(screen('EventEditorScreen')).toContain('api.discovery.home()');expect(screen('EventEditorScreen')).toContain('ActionDialog')})

test('native programme studio uses scoped real APIs for agenda, lineup and private PDF management',()=>{const p=screen('EventProgrammeScreen');for(const action of ['agenda','contributors','saveAgenda','saveContributor','removeAgenda','removeContributor','archiveProgramme','uploadEventArtwork'])expect(p).toContain('api.organizer.'+action);expect(p).toContain('canManageNativeEvent');expect(p).toContain('ActionDialog');expect(p).not.toContain('WebView')})

test('native seller payment settings are real preferences, not live checkout',()=>{const p=screen('SellerPaymentSettingsScreen');expect(p).toContain('api.marketplace.paymentSettings');expect(p).toContain('api.marketplace.savePaymentSettings');expect(p).toContain('api.marketplace.requestSettlement');expect(p).toContain('canRequestSettlement');expect(p).toContain('Verify email address');expect(p).not.toContain('WebView')})

test('dedicated native email verification is direct, scoped and secret-free in deep links',()=>{const v=screen('VerifyEmailScreen');expect(v).toContain('api.auth.verifyEmail(code,user.id)');expect(v).toContain('api.auth.resendVerification(user.id)');expect(v).toContain("returnTo:'VerifyEmail'");expect(screen('AccountScreen')).toContain("navigation.navigate('VerifyEmail')");expect(screen('SellerPaymentSettingsScreen')).toContain("navigation.navigate('VerifyEmail')");expect(v).not.toContain('WebView')})

test('native award studio is authorized, free-only and uses real competition endpoints',()=>{const p=screen('AwardsStudioScreen');for(const api of ['list','saveDraft','removeDraft','setStatus'])expect(p).toContain('api.competitions.'+api);expect(p).toContain('result.canManage');expect(p).toContain('awardPayload');expect(p).toContain('ActionDialog');expect(p).not.toContain('WebView');expect(screen('EventManagementScreen')).toContain("navigation.navigate('AwardsStudio'")})

test('compact storefront uses edge-to-edge cover and visible feedback across normal screens',()=>{const p=screen('MarketplaceStoreScreen');expect(p).toMatch(/hero:\{[^}]*minHeight:120(?:,|\})/);expect(p).not.toContain('heroSpacer');expect(p).toContain('StyleSheet.absoluteFillObject');expect(p).toContain('resizeMode="contain"');expect(p).toContain('StudioFeedback');const m=screen('MeetingAccessScreen');expect(m).toContain('cameraPreviewAllowed');expect(m).toContain('onMountError');expect(m).toContain('ensureDevicePermission');expect(m).toContain('FeedbackDialog')})

 test('event public actions use explicit labels and compact accessible icon buttons',()=>{const p=screen('EventDetailScreen');expect(p).toContain('Share Event</Text>');expect(p).toContain('Add to Calendar</Text>');expect(p).not.toContain('Calendar (.ics)</Text>');expect(p).toContain('void sharePublicEvent()');expect(p).toContain('void downloadCalendar()');expect(p).toMatch(/publicAction:\{[^}]*minHeight:44[^}]*flexDirection:'row'/)})
 test('storefront keeps compact phone hero and expands at tablet widths',()=>{const p=screen('MarketplaceStoreScreen');expect(p).toContain('viewportWidth>=680&&styles.wideHero');expect(readFileSync(new URL('./CatalogueGrid.tsx',import.meta.url),'utf8')).toContain('width>=680');expect(p).toContain('wideHero:{minHeight:180');expect(p).toContain('cover:{...StyleSheet.absoluteFillObject}');expect(p).toContain('buyerHero:{minHeight:0')})

test('native registration does not render raw JSX text before the optional phone form',()=>{
  const output=transpileModule(screen('RegisterScreen'),{compilerOptions:{jsx:JsxEmit.React}}).outputText
  // Inline whitespace becomes a raw string child of a React Native View.
  expect(/,\s*" "\s*,\s*mobileEnabled/.test(output)).toBe(false)
})

test('native provider history does not put raw text between profile panels after registration',()=>{
  const output=transpileModule(screen('ServicesScreen'),{compilerOptions:{jsx:JsxEmit.React}}).outputText
  // JSX spaces between inline expressions compile to direct raw children of
  // the history card View, an error that only surfaces once mine is nonempty.
  expect(/,\s*" "\s*,\s*\["TROTRO"/.test(output)).toBe(false)
  expect(/,\s*" "\s*,\s*cats\.some\(.*?c\.regulated/s.test(output)).toBe(false)
})

test('native transport history does not render raw whitespace when a fleet item exists',()=>{
  const source=readFileSync(new URL('../components/TransportFleetPanel.tsx',import.meta.url),'utf8')
  const output=transpileModule(source,{compilerOptions:{jsx:JsxEmit.React}}).outputText
  expect(/,\s*" "\s*,\s*v\.state === 'DRAFT'/.test(output)).toBe(false)
})
