import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('account grid has eight useful destinations including group meetings',()=>{
 const account=read('screens/AccountScreen.tsx').split('<SectionHeading title="Your account"/>')[1]?.split('<View style={styles.toolsSection}>')[0]??''
 expect(account.match(/<QuickTile /g)?.length).toBe(8)
 expect(account).toContain("navigation.navigate('PersonalMeetings')")
})
test('global overlays inherit the same persisted preference',()=>{
 expect(read('ui/AppearanceProvider.tsx')).toContain('override??globalDark')
 for(const component of ['AndroidUpdateNotice','IncomingCallInvitation','ForegroundActivity'])expect(read('components/'+component+'.tsx')).toContain('useAdaptiveStyles(baseStyles)')
})

test('profile editing, verification and organization count stay in the compact profile card',()=>{
 const source=read('screens/AccountScreen.tsx')
 const profile=source.split('<View style={styles.profile}>')[1]?.split('<View style={styles.quickGrid}>')[0]??''
 expect(profile).toContain('accessibilityLabel="Edit profile and branding"')
 expect(profile).toContain("navigation.navigate('EditProfile')")
 expect(profile).toContain('styles.verifiedBadge')
 expect(profile).toContain('user.emailVerifiedAt')
 expect(profile).toContain("navigation.navigate('VerifyEmail')")
 expect(profile).toContain('styles.metricBadge')
 expect(profile).toContain("memberships.length===1?'Organization':'Organizations'")
 expect(source.split('<View style={styles.quickGrid}>')[1]).not.toContain('Email verified')
 expect(source).not.toContain('>Edit profile & branding<')
 expect(source).toContain("metricRow:{flexDirection:'row',alignItems:'center'")
 expect(source).toContain('editIcon:{width:44,height:44')
})
