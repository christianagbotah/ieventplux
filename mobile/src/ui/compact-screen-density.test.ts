import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(screen:string)=>readFileSync(new URL('../screens/'+screen+'Screen.tsx',import.meta.url),'utf8')
test('marketplace and meeting lobby cap oversized previews while preserving routine touch targets',()=>{
 expect(read('Marketplace')).toContain('banner:{height:94')
 expect(read('Marketplace')).toContain('numColumns={columns}')
 expect(read('MarketplaceStore')).toContain('photoWrap:{height:158')
 expect(read('MarketplaceStore')).toContain('qtyButton:{height:44,width:44')
 expect(read('MeetingAccess')).toContain("aspectRatio:3/4,maxHeight:420")
 expect(read('MeetingAccess')).toContain("previewClose:{width:44,height:44")
 expect(read('MeetingAccess')).toContain('primaryButton:{backgroundColor:mobileDesign.emerald,minHeight:44')
 expect(read('MyTickets')).toContain("minHeight:44,justifyContent:'center'")
})

test('social and meeting directory screens retain compact media and grouped actions',()=>{
 expect(read('Following')).toContain('poster:{height:158')
 expect(read('LiveHub')).toContain('imageWrap:{height:158')
 expect(read('DirectMessages')).toContain('minHeight:44,padding:8')
 expect(read('Services')).toContain('minHeight:44,backgroundColor')
 expect(read('PersonalMeetings')).toContain("flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6")
 expect(read('PersonalMeetings')).toContain('{!m&&<View style={s.hero}>')
})

test('organizer and event detail surfaces use compact spacing without reducing ticket quantity targets',()=>{
 expect(read('OrganizerStudio')).toContain('minHeight:44,paddingHorizontal:12')
 expect(read('OrganizerStudio')).toContain('eventImage:{height:72,width:72')
 expect(read('EventDetail')).toContain('aspectRatio:16/9,maxHeight:220')
 expect(read('EventDetail')).toContain('minHeight:88')
 expect(read('EventDetail')).toContain('qtyButton:{width:48,height:48')
})
