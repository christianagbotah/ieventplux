import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),'utf8')
test('web and native claims need an explicit gesture and carry expected account',()=>{
 const web=read('../views/ClaimTicket.tsx'),native=read('../../../mobile/src/screens/MyTicketsScreen.tsx')
 expect(web).toContain("onClick={()=>void claim()}")
 expect(web).not.toContain("useEffect(() => {\n    if (!user")
 expect(web).toContain('{expectedUserId:account}')
 expect(native).toContain('Confirm and claim ticket')
 expect(native).toContain('api.tickets.claim(token,owner)')
 expect(native).toContain("effectiveTicketStatus(detail,clock)==='VALID'&&!fromCacheAt")
 expect(native).toContain('Confirm and create link')
})
test('claim continuation is validated and share links are built from the application origin',()=>{
 expect(read('../views/AuthView.tsx')).toContain('claimReturn=ticketClaimReturn(proposedReturn)')
 expect(read('../views/VerifyEmail.tsx')).toContain("ticketClaimReturn(route.query.get('returnTo'))")
 const me=read('../views/Me.tsx')
 expect(me).toContain('ticketClaimLink(window.location.origin,result.transferToken)')
 expect(me).not.toContain('window.location.origin}${result.claimUrl}')
 expect(me).toContain('!selectedTicket.offlineCopy')
})
