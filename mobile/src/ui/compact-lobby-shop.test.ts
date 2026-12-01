import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('shop gives discovery priority and groups account and seller actions',()=>{
 const shop=read('screens/MarketplaceScreen.tsx'),activity=read('components/MarketplaceActivity.tsx')
 expect(shop.indexOf('style={styles.hero}')).toBeLessThan(shop.indexOf('style={styles.cartSummary}'))
 expect(shop).toContain('requestsLabel="My purchase requests" onRequests={()=>navigation.navigate')
 expect(shop).toContain('placeholderTextColor={styles.cartSub.color}')
 expect(shop).toContain('Online checkout and delivery are not yet enabled.')
 expect(activity).toContain('<CompactActionRow>{onRequests?')
 expect(activity).toContain('onOpen(row.store.slug,row.id)')
})
test('meeting lobby prioritizes join and keeps host confirmation and themed waiting panel',()=>{
 const lobby=read('screens/PersonalMeetingsScreen.tsx'),invites=read('components/MeetingInvitations.tsx'),waiting=read('components/WaitingGuests.tsx')
 for(const x of ['Before joining','fullWidth disabled={busy} onPress={()=>void join()}','selected={mic}','selected={camera}',"destructive disabled={busy} onPress={()=>confirm('end')}",'Linking.openSettings()'])expect(lobby).toContain(x)
 expect(invites).toContain('useState(!meetingId)')
 expect(invites).toContain('contacts.length>0?<StudioField')
 expect(waiting).toContain('useAdaptiveStyles(studioStyles)')
 expect(waiting).toContain('local.header.backgroundColor')
 const actions=read('ui/CompactActions.tsx')
 expect(actions).toContain('minHeight:44')
 expect(actions).toContain('fontScale>1.25')
 expect(actions).toContain('accessibilityState={{disabled,selected}}')
})
