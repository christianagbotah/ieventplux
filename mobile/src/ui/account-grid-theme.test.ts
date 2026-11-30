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
