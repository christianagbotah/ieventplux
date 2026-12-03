import {test,expect} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('compact live directory preserves real server data and meetings',()=>{
 const s=read('../screens/LiveHubScreen.tsx')
 expect(s).toContain('Live & replays')
 expect(s).toContain('liveDirectory(await api.discovery.live(c.signal))')
 expect(s).toContain("navigation.navigate('PersonalMeetings')")
})
test('verification preserves account-bound code, resend and return',()=>{
 const s=read('../screens/VerifyEmailScreen.tsx')
 expect(s).toContain('api.auth.verifyEmail(code,user.id)')
 expect(s).toContain('resendWait(until)>0')
 expect(s).toContain('fullWidth label=')
 expect(s).toContain('Codes are entered only here, never in a deep link.')
})
test('planning and recommendations preserve informed choice',()=>{
 const s=read('../screens/EventPlannerScreen.tsx'),r=read('../screens/EventRecommendationsScreen.tsx'),c=read('../screens/ConciergeScreen.tsx')
 expect(s).toContain('No ticket is reserved.')
 expect(s).toContain('minHeight:44')
 expect(r).toContain('Reopening this screen starts with general suggestions.')
 expect(c).toContain('It will only be uploaded when you send it.')
 expect(c).toContain('Catalogue text chat is available. Voice is unavailable.')
 expect(c).toContain('result.available===true||result.catalogueChat===true')
 expect(c).toContain('result.available===true&&result.voiceAvailable===true')
 expect(c).toContain('voice&&!file&&!busy')
})
test('web utility screens retain expiry and privacy warnings',()=>{
 expect(read('../../../src/portal/views/VerifyEmail.tsx')).toContain('Codes expire after 30 minutes.')
 expect(read('../../../src/portal/views/EventCompareView.tsx')).toContain('Public events only')
 expect(read('../../../src/portal/views/ServiceEnquiries.tsx')).toContain('Quotes are non-binding and expire after 24 hours.')
})
