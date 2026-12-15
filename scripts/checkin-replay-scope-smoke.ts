/**
 * Synthetic DEV-seed-only replay isolation. Creates a temporary AdmissionScan;
 * never admits a ticket, sends payment or changes ticket status.
 */
import { randomUUID } from 'node:crypto'
import { db } from '../src/lib/db'
import { ApiError } from '../src/server/api'
import { processScan } from '../src/server/services/checkin'

if (process.env.NODE_ENV === 'production' || !/^postgres(?:ql)?:\/\/(?:[^@]+@)?(?:localhost|127\.0\.0\.1):\d+\//.test(process.env.DATABASE_URL??'')) {
  throw new Error('Scan isolation regression is forbidden in production.')
}

const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
  console.log('PASS ' + message)
}

async function mustConflict(task: () => Promise<unknown>, message: string) {
  try {
    await task()
    throw new Error('Unauthorized scan replay was unexpectedly allowed: ' + message)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error
    console.log('PASS ' + message)
  }
}

async function run() {
  const ticket = await db.ticket.findFirstOrThrow({
    where: { status: { in: ['VALID', 'CHECKED_IN'] } },
    select: { id: true, eventId: true, code: true, status: true },
  })
  const original = await db.user.findFirstOrThrow({ select: { id: true } })
  const anotherUser = await db.user.findFirstOrThrow({ where: { id: { not: original.id } }, select: { id: true } })
  const anotherEvent = await db.event.findFirstOrThrow({ where: { id: { not: ticket.eventId } }, select: { id: true } })
  const clientScanId = 'qa-checkin-' + randomUUID()
  const scan = await db.admissionScan.create({
    data: {
      eventId: ticket.eventId, ticketId: ticket.id, scannerId: original.id, clientScanId,
      result: 'DUPLICATE', source: 'ONLINE',
      note: 'Temporary CI replay-scope regression; no admission was made',
    },
  })
  try {
    const request = {
      eventId: ticket.eventId, scannerId: original.id, clientScanId,
      payload: ticket.code, source: 'ONLINE' as const,
    }
    const replay = await processScan(request)
    assert(replay.result === 'DUPLICATE' && replay.ticket?.code === ticket.code,
      'matching event, scanner and ticket safely recovers the original scan')
    await mustConflict(() => processScan({ ...request, eventId: anotherEvent.id }),
      'same ID from another event cannot disclose ticket holder')
    await mustConflict(() => processScan({ ...request, scannerId: anotherUser.id }),
      'same ID from another staff account cannot disclose ticket holder')
    await mustConflict(() => processScan({ ...request, payload: 'TKT-OTHER-CREDENTIAL' }),
      'same scan ID with another ticket credential cannot disclose ticket holder')
    const device=await db.deviceSession.create({data:{eventId:ticket.eventId,userId:original.id,name:'CI synthetic replay device',tokenHash:randomUUID()}})
    const boundId='qa-bound-device-'+randomUUID()
    try{
      await db.admissionScan.create({data:{eventId:ticket.eventId,ticketId:ticket.id,scannerId:original.id,deviceSessionId:device.id,clientScanId:boundId,result:'DUPLICATE',source:'ONLINE',note:'Synthetic retry scope'}})
      const bound={...request,clientScanId:boundId,deviceSessionId:device.id}
      assert((await processScan(bound)).result==='DUPLICATE','original registered device may safely retrieve prior result')
      await mustConflict(()=>processScan({...bound,deviceSessionId:null}),'bound scan cannot be replayed without its original device')
      await mustConflict(()=>processScan({...bound,deviceSessionId:'different-device'}),'bound scan cannot be replayed under another device')
    }finally{
      await db.admissionScan.deleteMany({where:{clientScanId:boundId}})
      await db.deviceSession.delete({where:{id:device.id}})
    }
    const foreignId='qa-cross-event-'+randomUUID()
    try {
      const foreign={...request,eventId:anotherEvent.id,clientScanId:foreignId}
      const outcomes=await Promise.all([processScan(foreign),processScan(foreign)])
      assert(outcomes.every(row=>row.result==='INVALID'&&!row.ticket&&row.detail==='This ticket belongs to a different event.'),'simultaneous wrong-event retries never disclose a foreign ticket holder')
      assert((await db.admissionScan.count({where:{clientScanId:foreignId}}))===1,'wrong-event replay preserves exactly one rejected audit entry')
      const retry=await processScan(foreign)
      assert(retry.result==='INVALID'&&!retry.ticket,'subsequent wrong-event retry remains redacted')
      await mustConflict(()=>processScan({...foreign,payload:'TKT-OTHER-CREDENTIAL'}),'wrong-event retry still requires the original credential')
    }finally{
      await db.admissionScan.deleteMany({where:{clientScanId:foreignId}})
    }
    const unchanged = await db.ticket.findUniqueOrThrow({ where: { id: ticket.id }, select: { status: true } })
    assert(unchanged.status === ticket.status, 'replay test makes no admission or ticket status change')
  } finally {
    await db.admissionScan.delete({ where: { id: scan.id } })
  }
}

try { await run() } finally { await db.$disconnect() }
