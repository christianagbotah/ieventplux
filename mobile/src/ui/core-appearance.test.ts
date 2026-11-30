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
