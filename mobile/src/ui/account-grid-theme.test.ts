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

test('compact profile uses accessible icon-only editing and inline organization and verification status',()=>{
 const source=read('screens/AccountScreen.tsx')
 const card=source.split('<View style={styles.profile}>')[1]?.split('<View style={styles.quickGrid}>')[0]??''
 expect(card).toContain('styles.nameRow')
 expect(card).toContain('accessibilityLabel="Edit profile and branding"')
 expect(card).toContain("navigation.navigate('EditProfile')")
 expect(card).toContain('styles.editIconSurface')
 expect(card).not.toContain('Edit profile & branding')
 expect(card).toContain('styles.orgMetric')
 expect(card).toContain('styles.metricBadge')
 expect(card).toContain("memberships.length===1?'Organization':'Organizations'")
 expect(card).toContain('styles.verifiedBadge')
 expect(card).toContain("navigation.navigate('VerifyEmail')")
 expect(source).toContain("editProfileIcon:{width:44,height:44")
 expect(source).toContain("profileBottom:{flexDirection:'row',flexWrap:'wrap'")
 expect(source).toContain("verifiedBadge:{marginLeft:'auto'")
 expect(source).not.toContain("user.emailVerifiedAt?'✓ Email verified':'Verify your email'")
})
