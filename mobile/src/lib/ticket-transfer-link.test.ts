import {expect,test} from 'bun:test'
import {validTicketTransferToken,ticketClaimReturn,ticketClaimLink,ticketTransferTokenFromInput} from './ticket-transfer-link'
const token='0123456789abcdef0123456789abcdef',origin='https://events.example.test',path='/claim/'+token,link=origin+'/#'+path
test('only exact local claim continuations are accepted',()=>{
 expect(validTicketTransferToken(token)).toBe(true)
 expect(ticketClaimReturn(path)).toBe(path)
 for(const v of [null,'//example.test'+path,path+'?next=anything',path+'/other',path+'%00','https://events.example.test'+path,'/claim/abc'])expect(ticketClaimReturn(v)).toBeNull()
})
test('link constructed from trusted origin; pasted lookalike or external links rejected',()=>{
 expect(ticketClaimLink(origin,token)).toBe(link)
 expect(ticketTransferTokenFromInput(' '+link+' ',origin)).toBe(token)
 expect(ticketTransferTokenFromInput(token,origin)).toBe(token)
 expect(ticketClaimLink('http://events.example.test',token)).toBeNull()
 expect(ticketClaimLink('https://user@events.example.test',token)).toBeNull()
 for(const v of ['https://other.example.test/#'+path,link+'?x=1',origin+'/x#'+path,origin+'/?x=1#'+path,'not a link'])expect(ticketTransferTokenFromInput(v,origin)).toBeNull()
})
