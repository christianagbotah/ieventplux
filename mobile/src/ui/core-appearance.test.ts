import {expect,test} from 'bun:test'
import {supportsDarkSurface} from '../lib/appearance-policy'
import {readFileSync} from 'node:fs'
test('core detail and meeting surfaces follow the saved theme',()=>{
 for(const route of ['PersonalMeetings','MeetingAccess','EventDetail','OrganizerStudio','EditProfile','Register'])expect(supportsDarkSurface(route)).toBe(true)
 const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 expect(read('components/FeedbackDialog.tsx')).toContain('useAdaptiveStyles(baseStyles)')
 expect(read('components/ActionDialog.tsx')).toContain('useAdaptiveStyles(baseStyles)')
 expect(read('screens/EventDetailScreen.tsx')).toContain('qtyButton:{width:48,height:48')
 expect(read('screens/MyTicketsScreen.tsx')).toContain('backgroundColor:"#ffffff"')
})

test('event detail nested components and marketplace requests inherit the theme independently',()=>{
 const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 for(const [name,count] of [['EventProgrammeSections',3],['EventLiveEngagement',2],['EventDemandCard',1],['SouvenirRequests',1],['MarketplaceRequests',1]] as const){
  const source=read('components/'+name+'.tsx')
  expect(source.match(/useAdaptiveStyles\(baseStyles\)/g)?.length).toBe(count)
  expect(source).not.toContain('const styles=StyleSheet.create(')
 }
 expect(read('components/EventLiveEngagement.tsx')).toContain('placeholderTextColor={styles.muted.color}')
 expect(read('components/EventProgrammeSections.tsx')).toContain('style={styles.profileDetails}')
 expect(read('ui/PremiumUI.tsx')).toContain('const tones={mint:[themed.labelMint,themed.labelMintText]')
})
