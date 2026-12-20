import {expect,test} from 'bun:test'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8')
test('ticket transfer and check-in share an atomic status and credential condition',()=>{
 const claim=read('../app/api/v1/tickets/transfer/[token]/route.ts')
 const scan=read('./services/checkin.ts')
 const issue=read('../app/api/v1/tickets/[id]/route.ts')
 expect(claim).toContain("where:{id:ticket.id,userId:ticket.userId,transferToken:token,status:'VALID',code:ticket.code,event:{endsAt:{gt:new Date()},status:{notIn:['ENDED','CANCELLED','POSTPONED']},deletedAt:null}}")
 expect(claim).toContain('transferToken:null,transferredFrom:ticket.userId,code:ticketCode()')
 expect(claim).toContain('if(changed.count!==1)')
 expect(issue).toContain("where:{id,userId:user.id,status:'VALID',code:ticket.code,event:{endsAt:{gt:new Date()},status:{notIn:['ENDED','CANCELLED','POSTPONED']},deletedAt:null}}")
 expect(scan).toContain("where: { id: ticket.id, eventId: req.eventId, status: 'VALID', code:ticket.code, event:{endsAt:{gt:admittedAt},status:{notIn:['ENDED','CANCELLED','POSTPONED']},deletedAt:null} }")
 expect(scan).toContain('isSameScanCredential(req.payload,ticket,verifyTicketSignature)')
 expect(scan).toContain("!changedCredential&&current.status === 'CHECKED_IN'")
})
