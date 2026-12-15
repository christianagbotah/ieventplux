/**
 * Round 38 regression: a private organizer listing may not reveal other
 * organizations' unpublished/invitation-only event records. DEV SEED ONLY.
 * No mutations or financial provider calls.
 */
import { db } from '../src/lib/db'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import sharp from 'sharp'
import { mediaFilePath, isPublicUploadName } from '../src/server/media-storage'

if (process.env.NODE_ENV === 'production') throw new Error('Development seed smoke must never run in production.')
const base = (process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '')
const seededPassword = 'Dev@12345'
const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message)
  console.log('PASS ' + message)
}

async function auth(email: string): Promise<string> {
  const res = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: seededPassword }),
  })
  assert(res.ok, 'seeded login for ' + email)
  const setCookie = res.headers.getSetCookie?.()[0] ?? res.headers.get('set-cookie') ?? ''
  const cookie = setCookie.split(';')[0]
  assert(cookie.startsWith('ievx_session='), 'signed-in session cookie issued')
  return cookie
}

async function list(cookie: string | undefined, search: string): Promise<{ status: number; data: any }> {
  const res = await fetch(base + '/events?' + search, { headers: cookie ? { Cookie: cookie } : {} })
  return { status: res.status, data: await res.json() }
}

async function main() {
  const chapel = await db.organization.findUniqueOrThrow({ where: { slug: 'lightworld-chapel' } })
  const ministries = await db.organization.findUniqueOrThrow({ where: { slug: 'lightworld-ministries' } })
  const publicOrg = await db.organization.findUniqueOrThrow({ where: { slug: 'ghana-tech-association' } })
  const anonymous = await list(undefined, 'mine=1')
  assert(anonymous.status === 401, 'private event inventory rejects anonymous caller')

  const attendee = await auth('ama@example.dev')
  const attendeeMine = await list(attendee, 'mine=1')
  assert(attendeeMine.status === 200 && attendeeMine.data.total === 0 && attendeeMine.data.items.length === 0, 'attendee cannot enumerate any organizer events')
  assert((await list(attendee, 'mine=1&orgId=' + chapel.id)).status === 403, 'attendee denied when guessing organization id')

  // Unaccepted invitations must never grant access to drafts, attendee lists
  // or organizer navigation. Clean up the test-only invitation even on error.
  const ama = await db.user.findUniqueOrThrow({ where: { email: 'ama@example.dev' } })
  const pendingInvite = await db.membership.create({
    data: { userId: ama.id, orgId: ministries.id, role: 'EVENT_MANAGER', acceptedAt: null },
  })
  try {
    assert((await list(attendee, 'mine=1&orgId=' + ministries.id)).status === 403, 'pending invitation grants no private event access')
    const pendingMine = await list(attendee, 'mine=1')
    assert(pendingMine.status === 200 && pendingMine.data.total === 0, 'pending invitation excluded from own org list')
    const me = await fetch(base + '/auth/me', { headers: { Cookie: attendee } }).then((res) => res.json())
    assert(!(me.memberships ?? []).some((m: any) => m.orgId === ministries.id), 'unaccepted invitation excluded from authorized session memberships')
  } finally {
    await db.membership.delete({ where: { id: pendingInvite.id } })
  }

  const pastor = await auth('pastor@lightworld.dev')
  if(process.env.CI==='true'&&process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const staff=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'},select:{id:true}})
    const event=await db.event.findFirstOrThrow({where:{orgId:chapel.id,deletedAt:null,status:'PUBLISHED'},select:{id:true}})
    for(const action of ['orders','attendees','stats']){
      const path=base+'/events/'+event.id+'/'+action
      const get=(cookie:string,query:string)=>fetch(path+'?'+query,{headers:{Cookie:cookie}})
      const good=await get(pastor,'expectedUserId='+staff.id+'&page=1&pageSize=25')
      assert(good.ok&&good.headers.get('cache-control')?.includes('no-store'),'private '+action+' response is non-cacheable')
      assert((await get(pastor,'expectedUserId='+ama.id)).status===409,'stale account cannot read '+action)
      assert((await get(attendee,'expectedUserId='+ama.id)).status===403,'unrelated account cannot read '+action)
      if(action!=='stats'){
        const data=await good.json()
        assert(data.page===1&&data.pageSize===25&&Array.isArray(data.items)&&data.items.length<=25,'bounded '+action+' page')
        assert((await get(pastor,'page=1.5')).status===400,'fractional '+action+' page denied')
      }
    }
  }
  if(process.env.CI==='true'&&process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const staff=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'},select:{id:true}})
    const recommend=async(body:object,cookie?:string)=>{
      const response=await fetch(base+'/ai/recommend',{method:'POST',headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:JSON.stringify(body)})
      return {status:response.status,data:await response.json(),headers:response.headers}
    }
    assert((await recommend({personalize:true})).status===401,'anonymous recommendation history request denied')
    assert((await recommend({personalize:true,expectedUserId:staff.id},attendee)).status===409,'recommendation history account mismatch denied')
    assert((await recommend({personalize:true},attendee)).status===409,'personalization requires explicit current account')
    const general=await recommend({},attendee)
    assert(general.status===200&&general.data.source==='CATALOGUE'&&general.data.personalized===false&&Object.keys(general.data.reasons).length===0&&general.headers.get('cache-control')?.includes('no-store'),'legacy recommendation request uses only general private catalogue results')
    const chosen=await recommend({personalize:true,expectedUserId:ama.id},attendee)
    assert(chosen.status===200&&chosen.data.source==='CATALOGUE'&&Array.isArray(chosen.data.items)&&chosen.data.items.length<=4,'explicit account-scoped recommendation operates without model generation')
  }

  if(process.env.CI==='true'&&process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const staff=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'},select:{id:true}})
    const get=async(owner:string,cookie?:string)=>{
      const r=await fetch(base+'/me/sessions?expectedUserId='+encodeURIComponent(owner),{headers:cookie?{Cookie:cookie}:{}})
      return {status:r.status,data:await r.json(),headers:r.headers}
    }
    assert((await get(ama.id)).status===401,'anonymous cannot view account sessions')
    assert((await get(staff.id,attendee)).status===409,'stale account cannot view other account sessions')
    const mine=await get(ama.id,attendee)
    assert(mine.status===200&&mine.headers.get('cache-control')?.includes('no-store'),'own sessions are private and non-cacheable')
    assert(mine.data.items.filter((row:{current:boolean})=>row.current).length===1&&mine.data.items[0]?.current===true,'current sign-in is identified and first')
    assert(mine.data.items.every((row:object)=>Object.keys(row).sort().join(',')==='createdAt,current,device,expiresAt,lastSeenAt'),'session summaries never expose ids, raw agent, IP or credentials')
    assert(mine.data.total===await db.session.count({where:{userId:ama.id,revokedAt:null,expiresAt:{gt:new Date()}}}),'session total is scoped to current account')
    const legacy=await fetch(base+'/auth/sessions?expectedUserId='+encodeURIComponent(ama.id),{headers:{Cookie:attendee}})
    const legacyData=await legacy.json()
    assert(legacy.ok&&legacy.headers.get('cache-control')?.includes('no-store')&&legacyData.items[0]?.current===true,'legacy session list shares private current-session overview')
    assert(legacyData.items.every((row:object)=>Object.keys(row).sort().join(',')==='createdAt,current,device,elevated,expiresAt,id,lastSeenAt'),'legacy list retains identifier but excludes raw metadata')
    assert(legacyData.total===mine.data.total&&legacyData.pageSize===50,'legacy count and page size reflect shared snapshot')
    assert((await fetch(base+'/auth/sessions?expectedUserId='+encodeURIComponent(staff.id),{headers:{Cookie:attendee}})).status===409,'legacy session list rejects mismatched account')
    const profile=await fetch(base+'/auth/me',{headers:{Cookie:attendee}})
    assert(profile.headers.get('cache-control')?.includes('no-store'),'private session bootstrap cannot be cached')

  }

  if(process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const tier=await db.ticketType.findFirstOrThrow({where:{orgId:chapel.id},select:{id:true,eventId:true}})
    const ticket=await db.ticket.create({data:{ticketTypeId:tier.id,eventId:tier.eventId,userId:ama.id,code:'TKT-CI-'+randomUUID(),holderName:'Synthetic wallet holder',qrSecret:'synthetic-wallet-fixture'}})
    const get=async(path:string,cookie?:string)=>fetch(base+path,{headers:cookie?{Cookie:cookie}:{}})
    try{
      const response=await get('/tickets/'+ticket.id,attendee),data=await response.json()
      assert(response.ok&&data.ticket.id===ticket.id&&response.headers.get('cache-control')?.includes('no-store'),'holder receives private ticket detail')
      assert(Object.keys(data.ticket).sort().join(',')===['id','eventId','code','holderName','status','checkedInAt','seatInfo','event','ticketType','qrPayload','qrSvg','qrArtworkReady'].sort().join(','),'ticket detail is limited to reviewed wallet fields')
      assert((await get('/tickets/'+ticket.id,pastor)).status===404,'organizer staff cannot open another attendee personal entry pass')
      assert((await get('/tickets/'+ticket.id)).status===401,'anonymous ticket detail denied')
      const listResponse=await get('/tickets?pageSize=1&page=1',attendee),page=await listResponse.json()
      assert(listResponse.ok&&listResponse.headers.get('cache-control')?.includes('no-store')&&page.page===1&&typeof page.hasMore==='boolean','wallet listing is private and paginated')
      assert(page.items.every((row:object)=>Object.keys(row).sort().join(',')===['id','eventId','code','holderName','status','checkedInAt','event','ticketType'].sort().join(',')),'wallet list returns only reviewed summary fields')
    }finally{await db.ticket.delete({where:{id:ticket.id}})}
  }

  if(process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const marker='ci-payment-status-'+randomUUID()
    const invoice=await db.invoice.create({data:{orgId:chapel.id,number:marker,description:'Synthetic private receipt',amountMinor:1000,status:'DUE'}})
    const attempt=await db.paymentAttempt.create({data:{invoiceId:invoice.id,reference:marker,amountMinor:1000,provider:'SIMULATOR',providerToken:'CI-NOT-FOR-CLIENT',status:'PENDING'}})
    const get=(cookie?:string)=>fetch(base+'/payments/initiate?reference='+encodeURIComponent(marker),{headers:cookie?{Cookie:cookie}:{}})
    try{
      assert((await get()).status===401,'anonymous payment status is denied')
      assert((await get(attendee)).status===404,'unrelated account cannot inspect subscription payment')
      const response=await get(pastor),data=await response.json()
      assert(response.ok&&response.headers.get('cache-control')?.includes('no-store')&&data.attempt.amountMinor===1000&&data.invoice.number===marker,'authorized organization finance receives private receipt status')
      assert(!JSON.stringify(data).includes('CI-NOT-FOR-CLIENT')&&!('invoiceId' in data.attempt)&&!('orderId' in data.attempt),'payment status contains no gateway credentials or internal identifiers')
    }finally{await db.paymentAttempt.delete({where:{id:attempt.id}});await db.invoice.delete({where:{id:invoice.id}})}
  }

  // Notification inbox: isolated synthetic records; no external delivery.
  if (process.env.IEVENTPLUX_ISOLATED_DB_TEST === 'yes') {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'pastor@lightworld.dev' } })
    const createdAt = new Date(Date.now() + 60_000)
    const own = await db.notification.create({ data: { userId: ama.id, type: 'REMINDER', title: 'Synthetic attendee alert', body: 'Test only', link: '#/me?tab=tickets', createdAt } })
    const other = await db.notification.create({ data: { userId: owner.id, type: 'SYSTEM', title: 'Synthetic organizer alert', body: 'Test only', createdAt } })
    const extra = await db.notification.create({ data: { userId: ama.id, type: 'SYSTEM', title: 'Synthetic older alert', body: 'Test only', createdAt: new Date(createdAt.getTime() - 1000) } })
    let newerId:string|undefined
    try {
      const anon = await fetch(base + '/notifications')
      const anonData = await anon.json()
      assert(anon.ok && anonData.items.length === 0 && anon.headers.get('cache-control')?.includes('no-store'), 'anonymous inbox is empty and never cached')
      const response = await fetch(base + '/notifications?pageSize=50', { headers: { Cookie: attendee } })
      const inbox = await response.json()
      assert(response.ok && response.headers.get('cache-control')?.includes('no-store') && inbox.items.some((n: {id:string}) => n.id === own.id) &&
        !inbox.items.some((n: {id:string}) => n.id === other.id), 'notification inbox is private to the signed-in account')
      const first = await fetch(base + '/notifications?page=1&pageSize=1', { headers: { Cookie: attendee } }).then(r => r.json())
      assert(first.items.length === 1 && first.items[0].id === own.id && typeof first.hasMore === 'boolean', 'notification pagination returns stable page and hasMore')
      assert(first.nextCursor === own.id, 'notification cursor identifies the last row')
      const newer=await db.notification.create({data:{userId:ama.id,type:'SYSTEM',title:'Synthetic intervening alert',body:'Test only',createdAt:new Date(createdAt.getTime()+1000)}})
      newerId=newer.id
      const next=await fetch(base+'/notifications?pageSize=1&before='+encodeURIComponent(first.nextCursor),{headers:{Cookie:attendee}}).then(r=>r.json())
      assert(next.items.length===1&&next.items[0].id===extra.id,'new notification does not shift older cursor page')
      const foreign=await fetch(base+'/notifications?before='+encodeURIComponent(other.id),{headers:{Cookie:attendee}})
      assert(foreign.status===400,'foreign account notification cursor rejected')
      const mark = (id: string) => fetch(base + '/notifications', { method: 'POST', headers: { Cookie: attendee, 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      assert((await mark(other.id)).status===404 && !(await db.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt, 'foreign alert acknowledgement returns not found and never marks it read')
      const acknowledged = await mark(own.id)
      assert(acknowledged.ok && acknowledged.headers.get('cache-control')?.includes('no-store') && !!(await db.notification.findUniqueOrThrow({ where: { id: own.id } })).readAt, 'own notification read is server acknowledged')
      console.log('NATIVE_NOTIFICATION_INBOX_SCOPE_PASS')
    } finally {
      await db.notification.deleteMany({ where: { id: { in: [own.id, other.id, extra.id, ...(newerId?[newerId]:[])] } } })
    }
  }
  if(process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const owner=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'}})
    const org=await db.organization.create({data:{name:'Synthetic organizer profile',slug:'profile-qa-'+randomUUID(),ownerId:owner.id,orgType:'COMPANY',status:'ACTIVE',verifiedAt:new Date(),profileDetails:JSON.stringify({registrationNumber:'TEST-PRIVATE',industry:'Initial'})}})
    const files:string[]=[]
    const endpoint=base+'/orgs/'+org.slug+'/profile'
    const get=(cookie?:string)=>fetch(endpoint,{headers:cookie?{Cookie:cookie}:{}})
    const patch=(cookie:string,data:unknown)=>fetch(endpoint,{method:'PATCH',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(data)})
    const brand=async(cookie:string,purpose:string)=>{
      const bytes=await sharp({create:{width:32,height:32,channels:3,background:'#08796c'}}).png().toBuffer()
      const form=new FormData()
      form.append('file',new Blob([Uint8Array.from(bytes)],{type:'image/png'}),'synthetic.png');form.append('purpose',purpose)
      const response=await fetch(base+'/orgs/'+org.id+'/branding',{method:'POST',headers:{Cookie:cookie},body:form})
      const result=await response.json()
      if(response.ok&&typeof result.url==='string'&&result.url.startsWith('/uploads/')){
        const filename=result.url.slice('/uploads/'.length)
        if(isPublicUploadName(filename))files.push(filename)
      }
      return {status:response.status,result}
    }
    try{
      const ownerResponse=await get(pastor), ownerProfile=await ownerResponse.json()
      assert(ownerProfile.myOrg&&ownerProfile.canEdit&&!ownerProfile.following&&ownerResponse.headers.get('cache-control')?.includes('no-store'),'owner access resolved independently of membership and not cached')
      const anonymousProfile=await get().then(r=>r.json())
      assert(!anonymousProfile.canEdit&&!anonymousProfile.myOrg&&!anonymousProfile.org.profileDetails.registrationNumber,'public profile hides edit access and private registration number')
      assert((await patch(attendee,{tagline:'Unauthorized'})).status===403,'outsider cannot edit profile')
      assert((await brand(attendee,'logo')).status===403,'outsider cannot upload branding')
      const member=await db.membership.create({data:{orgId:org.id,userId:ama.id,role:'ADMIN'}})
      assert(!(await get(attendee).then(r=>r.json())).canEdit,'pending admin cannot edit')
      await db.membership.update({where:{id:member.id},data:{acceptedAt:new Date(),role:'EVENT_MANAGER'}})
      const staff=await get(attendee).then(r=>r.json())
      assert(staff.myOrg&&!staff.canEdit&&(await patch(attendee,{tagline:'Staff'})).status===403,'event manager cannot edit profile')
      await db.membership.update({where:{id:member.id},data:{role:'ADMIN'}})
      assert((await get(attendee).then(r=>r.json())).canEdit,'accepted admin can edit')
      assert((await patch(pastor,{name:'Unreviewed new identity'})).status===403,'verified name is protected')
      assert((await patch(pastor,{tagline:'Updated public profile',profileDetails:{industry:'Technology',registrationNumber:'attempted overwrite'}})).ok,'owner saves public profile')
      const picture=await brand(pastor,'logo'),banner=await brand(attendee,'cover')
      assert(picture.status===201&&banner.status===201&&picture.result.url!==banner.result.url,'owner picture and authorized admin banner uploads succeed')
      const updated=await db.organization.findUniqueOrThrow({where:{id:org.id}})
      assert(updated.tagline==='Updated public profile'&&updated.logoUrl===picture.result.url&&updated.coverUrl===banner.result.url&&JSON.parse(updated.profileDetails).registrationNumber==='TEST-PRIVATE','profile, images and private registration preservation verified')
      await db.organization.update({where:{id:org.id},data:{status:'SUSPENDED'}})
      assert(!(await get(pastor).then(r=>r.json())).canEdit&&(await patch(pastor,{tagline:'Suspended edit'})).status===403,'suspended organizer cannot edit')
      console.log('ORGANIZER_PROFILE_EDIT_SCOPE_PASS')
    }finally{
      await db.organization.delete({where:{id:org.id}})
      for(const filename of files)await unlink(mediaFilePath(filename)).catch(()=>{})
    }
  }
  const own = await list(pastor, 'mine=1&orgId=' + chapel.id + '&pageSize=50')
  assert(own.status === 200 && own.data.total > 0, 'organizer accesses own organization')
  assert(own.data.items.every((item: any) => item.org.id === chapel.id), 'requested org listing is tenant scoped')
  // Targeted attendee deep links must never bypass the accepted-membership
  // organization boundary, even for an existing unlisted or older event.
  const firstOwnId = own.data.items[0].id as string
  const targeted = await list(pastor, 'mine=1&orgId=' + chapel.id + '&eventId=' + firstOwnId)
  assert(targeted.status === 200 && targeted.data.total === 1 && targeted.data.items[0]?.id === firstOwnId,
    'organizer may select a specific event through a tenant-scoped deep link')
  // Event admission monitoring must remain inside the same accepted
  // membership boundary and must never leak ticket credentials or holders.
  const anonymousMonitor = await fetch(base + '/checkin/monitor?eventId=' + firstOwnId)
  assert(anonymousMonitor.status === 401, 'anonymous user cannot view admission operations')
  const unauthorizedMonitor = await fetch(base + '/checkin/monitor?eventId=' + firstOwnId, {
    headers: { Cookie: attendee },
  })
  assert(unauthorizedMonitor.status === 403, 'ordinary attendee cannot monitor check-in operations')
  const organizerMonitor = await fetch(base + '/checkin/monitor?eventId=' + firstOwnId, {
    headers: { Cookie: pastor },
  })
  const organizerMonitorData = await organizerMonitor.json()
  assert(organizerMonitor.status === 200 &&
    organizerMonitorData.eventId === firstOwnId &&
    Number.isInteger(organizerMonitorData.totals.admitted) &&
    Number.isInteger(organizerMonitorData.totals.validToAdmit) &&
    Array.isArray(organizerMonitorData.scanners) &&
    Array.isArray(organizerMonitorData.alerts) &&
    Array.isArray(organizerMonitorData.devices),
    'accepted organizer can load read-only, event-scoped admission operations')
  const disallowedFields = ['ticketId', 'holderName', 'holderEmail', 'code', 'qrSecret', 'tokenHash', 'deviceToken', 'payload']
  const secretLeak = JSON.stringify(organizerMonitorData)
  assert(!disallowedFields.some((field) => secretLeak.includes('"' + field + '"')),
    'monitoring payload omits ticket credentials, attendee PII and device secrets')
  assert(organizerMonitor.headers.get('cache-control')?.includes('no-store'),
    'private monitoring response is never cached')
  const otherOrgEvent = await db.event.findFirstOrThrow({ where: { orgId: ministries.id }, select: { id: true } })
  const forbiddenMonitor = await fetch(base + '/checkin/monitor?eventId=' + otherOrgEvent.id, {
    headers: { Cookie: pastor },
  })
  assert(forbiddenMonitor.status === 403, 'organizer cannot monitor a different organization event')

  const crossOrgEvent = await list(pastor, 'mine=1&orgId=' + chapel.id + '&eventId=' + otherOrgEvent.id)
  assert(crossOrgEvent.status === 200 && crossOrgEvent.data.total === 0 && crossOrgEvent.data.items.length === 0,
    'organizer cannot retrieve another organization event by guessed id')
  assert((await list(attendee, 'mine=1&orgId=' + chapel.id + '&eventId=' + firstOwnId)).status === 403,
    'attendee cannot use targeted event lookup without an accepted membership')
  assert((await list(pastor, 'mine=1&orgId=' + chapel.id + '&eventId=..%2Fsecret')).status === 400,
    'malformed targeted event IDs are rejected')
  const allOwn = await list(pastor, 'mine=1&pageSize=50')
  assert(allOwn.status === 200 && allOwn.data.items.every((item: any) => item.org.id === chapel.id), 'unfiltered mine listing excludes unrelated organizations')
  assert((await list(pastor, 'mine=1&orgId=' + ministries.id)).status === 403, 'organizer cannot enumerate another organization')
  assert((await list(pastor, 'mine=1&orgId=' + publicOrg.id)).status === 403, 'organizer cannot access unrelated published inventory privately')

  const multiOrg = await auth('media@lightworld.dev')
  const combined = await list(multiOrg, 'mine=1&pageSize=50')
  assert(combined.status === 200 && combined.data.items.length > 0, 'multi-org member can list joined events')
  assert(combined.data.items.every((item: any) => [chapel.id, ministries.id].includes(item.org.id)), 'multi-org results limited to accepted memberships')
  const globalAdmin = await auth('admin@ieventplux.dev')
  const staffMine = await list(globalAdmin, 'mine=1')
  assert(staffMine.status === 200 && staffMine.data.items.length === 0, 'platform admin cannot bypass member tenant access')

  // Synthetic scanner session: tenant ownership, audit, and immediate
  // revocation are checked over real HTTP. No ticket is scanned.
  const registerResponse = await fetch(base + '/checkin/device-sessions', {
    method: 'POST', headers: { Cookie: pastor, 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId: firstOwnId, name: 'CI synthetic Gate A' }),
  })
  assert(registerResponse.status === 200, 'organizer may register a named device session')
  const registered = await registerResponse.json()
  const sessionId = String(registered.deviceSessionId)
  try {
    const updateSession = async (cookie: string, eventId: string, operation: string, name?: string) =>
      fetch(base + '/checkin/device-sessions', {
        method: 'PATCH', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, deviceSessionId: sessionId, operation, name }),
      })
    const listing = await fetch(base + '/checkin/device-sessions?eventId=' + firstOwnId,
      { headers: { Cookie: pastor } })
    const listed = await listing.json()
    assert(listing.status === 200 && !JSON.stringify(listed).includes('tokenHash'),
      'scanner inventory never exposes token hashes')
    assert((await updateSession(attendee, firstOwnId, 'REVOKE')).status === 403,
      'unrelated attendee may not revoke the event scanner')
    assert((await updateSession(pastor, otherOrgEvent.id, 'REVOKE')).status === 403,
      'scanner mutations cannot cross organization boundaries')
    assert((await updateSession(pastor, firstOwnId, 'RENAME', 'Approved Gate A')).status === 200,
      'organizer may rename its scanner')
    const snapshot = await fetch(base + '/checkin/monitor?eventId=' + firstOwnId,
      { headers: { Cookie: pastor } }).then((response) => response.json())
    assert(snapshot.devices.some((device: { id: string; canManage: boolean }) =>
      device.id === sessionId && device.canManage),
      'monitor marks organizer-owned scanners manageable')
    const staff=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'}})
    const scopedProof=(cookie:string,owner:string,eventId=firstOwnId,device=sessionId)=>fetch(base+'/checkin/roster-proof?eventId='+encodeURIComponent(eventId)+'&expectedUserId='+encodeURIComponent(owner)+'&deviceSessionId='+encodeURIComponent(device),{headers:{Cookie:cookie}})
    const proofResponse=await scopedProof(pastor,staff.id)
    const proof=await proofResponse.json()
    assert(proofResponse.ok&&proofResponse.headers.get('cache-control')?.includes('no-store')&&proof.captureAuthorization?.deviceSessionId===sessionId&&proof.captureAuthorization?.userId===staff.id&&proof.captureAuthorization?.eventId===firstOwnId&&proof.captureAuthorization?.expiresAt===proof.expiresAt,'active scanner receives a bounded account/event capture authorization')
    assert(!JSON.stringify(proof).includes('tokenHash')&&!JSON.stringify(proof).includes('deviceToken'),'scanner capture authorization does not expose device tokens')
    assert((await scopedProof(pastor,ama.id)).status===403,'wrong account cannot obtain scanner capture authorization')
    assert((await scopedProof(attendee,ama.id)).status===403,'unrelated attendee cannot obtain scanner capture authorization')
    assert((await scopedProof(pastor,staff.id,otherOrgEvent.id)).status===403,'cross-organization scanner authorization denied')
    assert((await scopedProof(pastor,staff.id,firstOwnId,'missing-scanner')).status===403,'unknown scanner authorization denied')
    assert((await updateSession(pastor, firstOwnId, 'REVOKE')).status === 200,
      'organizer may revoke its scanner')
    const revokedScan = await fetch(base + '/checkin/scan', {
      method: 'POST', headers: { Cookie: pastor, 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: firstOwnId, deviceSessionId: sessionId,
        payload: 'SYNTHETIC-NO-TICKET', clientScanId: 'synthetic-revoked-smoke' }),
    })
    assert(revokedScan.status === 403, 'revoked scanner cannot submit ticket scans')
    const revokedSync = await fetch(base + '/checkin/sync', {
      method: 'POST', headers: { Cookie: pastor, 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: firstOwnId, deviceSessionId: sessionId, scans: [] }),
    })
    assert(revokedSync.status === 403, 'revoked scanner cannot synchronize scans')
    assert((await scopedProof(pastor,staff.id)).status===403,'revoked scanner cannot refresh local capture authorization')
    const replay=(scans:unknown[],expectedUserId=staff.id)=>fetch(base+'/checkin/sync',{
      method:'POST',headers:{Cookie:pastor,'Content-Type':'application/json'},body:JSON.stringify({eventId:firstOwnId,expectedUserId,scans}),
    })
    const invalid={payload:'SYNTHETIC-NO-TICKET-'+randomUUID(),clientScanId:'ci-offline-'+randomUUID()}
    assert((await replay([invalid],ama.id)).status===403,'account mismatch cannot replay pending ticket scans')
    assert((await replay(Array.from({length:201},(_,i)=>({...invalid,clientScanId:'ci-limit-'+i})))).status===400,'oversized batch rejected without truncation')
    assert((await replay([invalid,invalid])).status===400,'duplicate scan ids rejected before processing')
    const ack=await replay([invalid])
    const ackPayload=await ack.json()
    assert(ack.ok&&ackPayload.synced===1&&ackPayload.results[0].clientScanId===invalid.clientScanId&&ackPayload.results[0].result==='INVALID'&&ack.headers.get('cache-control')?.includes('no-store'),'server acknowledges exact scan id and result without caching')
    const roster=await fetch(base+'/checkin/roster?eventId='+encodeURIComponent(firstOwnId)+'&expectedUserId='+encodeURIComponent(staff.id),{headers:{Cookie:pastor}})
    assert(roster.ok&&roster.headers.get('cache-control')?.includes('no-store'),'authorized offline roster is private and non-cacheable')
    assert((await fetch(base+'/checkin/roster?eventId='+encodeURIComponent(firstOwnId)+'&expectedUserId='+encodeURIComponent(ama.id),{headers:{Cookie:pastor}})).status===403,'account mismatch cannot retrieve roster')

    const actions = await db.auditLog.findMany({
      where: { entityType: 'DeviceSession', entityId: sessionId }, select: { action: true },
    })
    assert(actions.some((row) => row.action === 'CHECKIN_SCANNER_RENAMED') &&
      actions.some((row) => row.action === 'CHECKIN_SCANNER_REVOKED'),
      'rename and revocation have durable audit events')
  } finally {
    await db.auditLog.deleteMany({ where: { entityType: 'DeviceSession', entityId: sessionId } })
    await db.deviceSession.delete({ where: { id: sessionId } })
  }

  const broadcast = await db.liveBroadcast.findFirstOrThrow({
    where: { event: { visibility: 'PUBLIC', status: 'LIVE' } },
    select: { eventId: true },
  })
  const detail = await fetch(base + '/events/' + broadcast.eventId).then((res) => res.json())
  assert((detail.event?.broadcasts ?? []).length > 0, 'public event detail includes broadcast metadata')
  const secretFields = ['ingestUrl', 'streamKeyHash', 'streamKeyId', 'recordingUrl', 'createdById']
  assert(
    detail.event.broadcasts.every((row: Record<string, unknown>) => secretFields.every((field) => !(field in row))),
    'event detail never exposes internal broadcaster credentials or recording origins',
  )
  assert(!('media' in detail.event), 'event response omits raw internal media records')

  if(process.env.CI==='true'&&process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const sourceEvent=await db.event.findUniqueOrThrow({where:{id:broadcast.eventId},select:{id:true,orgId:true}})
    const fixture=await db.mediaAsset.create({data:{orgId:sourceEvent.orgId,eventId:sourceEvent.id,kind:'CLIP',status:'READY',url:'/ci-reel-preview.png',caption:'Synthetic reaction QA',views:7}})
    const staff=await db.user.findUniqueOrThrow({where:{email:'pastor@lightworld.dev'},select:{id:true}})
    const payload={targetType:'MEDIA',targetId:fixture.id,kind:'HEART'}
    const react=async(cookie:string|undefined,body:object)=>{
      const r=await fetch(base+'/social/reaction',{method:'POST',headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json','x-forwarded-for':'192.0.2.113'},body:JSON.stringify(body)})
      return {status:r.status,data:await r.json(),headers:r.headers}
    }
    const feed=async(cookie?:string,owner?:string)=>{
      const r=await fetch(base+'/discovery/reels'+(owner?'?expectedUserId='+encodeURIComponent(owner):''),{headers:cookie?{Cookie:cookie}:{}})
      return {status:r.status,data:await r.json(),headers:r.headers}
    }
    const item=(response:Awaited<ReturnType<typeof feed>>)=>response.data.clips?.find((clip:{id:string})=>clip.id===fixture.id)
    try{
      assert((await react(undefined,payload)).status===401,'anonymous cannot react')
      assert((await react(attendee,{...payload,expectedUserId:staff.id})).status===409,'stale account cannot react')
      const requests=await Promise.all([react(attendee,payload),react(attendee,{...payload,active:true,expectedUserId:ama.id})])
      assert(requests.every(r=>r.status===200&&r.data.targetId===fixture.id&&r.data.reacted===true),'concurrent Love and legacy retry both acknowledge active')
      assert(await db.reaction.count({where:{targetType:'MEDIA',targetId:fixture.id,userId:ama.id,kind:'HEART'}})===1,'one durable heart row after concurrent writes')
      const mine=await feed(attendee,ama.id)
      assert(mine.status===200&&mine.headers.get('cache-control')?.includes('no-store')&&item(mine)?.myReaction===true,'private signed-in feed restores stored Love state')
      assert(item(await feed(pastor,staff.id))?.myReaction===false&&item(await feed())?.myReaction===false,'other account and anonymous feed never reveal another viewer reaction')
      assert((await feed(attendee,staff.id)).status===409,'account mismatch cannot obtain personalized feed')
      assert((await react(attendee,{...payload,active:false})).data.reacted===false&&(await react(attendee,{...payload,active:false})).data.reacted===false,'removing Love can be retried')
      assert(item(await feed(attendee,ama.id))?.myReaction===false,'removed state survives refresh')
      assert((await db.mediaAsset.findUniqueOrThrow({where:{id:fixture.id}})).views===7,'Love never increments video views')
      await db.mediaAsset.update({where:{id:fixture.id},data:{status:'PROCESSING'}})
      assert((await react(attendee,payload)).status===404&&!item(await feed()),'pending clip cannot be reacted to or discovered')
    }finally{
      await db.reaction.deleteMany({where:{targetType:'MEDIA',targetId:fixture.id}})
      await db.mediaAsset.delete({where:{id:fixture.id}})
    }
    console.log('REEL_REACTION_HTTP_SMOKE_PASS')
  }


  if(process.env.IEVENTPLUX_ISOLATED_DB_TEST==='yes'){
    const fixture=await db.liveBroadcast.create({data:{eventId:broadcast.eventId,title:'Synthetic broadcast privacy QA',accessPolicy:'FREE',status:'LIVE',viewerCapacity:50,startedAt:new Date()}})
    const path='/broadcasts/'+fixture.id
    const call=async(endpoint:string,cookie?:string,input?:object)=>{
      const r=await fetch(base+endpoint,{method:input?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:input?JSON.stringify(input):undefined})
      return {status:r.status,data:await r.json(),headers:r.headers}
    }
    try{
      const meta=await call(path+'/detail')
      assert(meta.status===200&&meta.data.access.allowed===false&&secretFields.every(k=>!(k in meta.data.broadcast)),'anonymous metadata is minimized and requires sign-in for viewing')
      assert((await call(path+'/chat')).status===401,'anonymous broadcast chat denied')
      const publicRows=await call('/broadcasts')
      assert(publicRows.status===200&&publicRows.data.items.every((r:Record<string,unknown>)=>secretFields.every(k=>!(k in r))),'legacy broadcast catalogue never returns internal fields')
      const played=await call(path+'/play',attendee,{})
      assert(played.status===200&&played.headers.get('cache-control')?.includes('no-store')&&played.data.mode==='LIVE','eligible viewer receives private preview session')
      const token=played.data.playbackToken
      assert((await call(path+'/heartbeat',pastor,{token})).status===403,'another account cannot heartbeat viewer session')
      assert((await call(path+'/heartbeat',attendee,{token})).status===200,'viewer may heartbeat own session')
      await db.liveBroadcast.update({where:{id:fixture.id},data:{accessPolicy:'INVITED'}})
      assert((await call(path+'/heartbeat',attendee,{token})).status===403,'heartbeat re-evaluates current viewing policy')
      const privateEvent=await db.event.findFirstOrThrow({where:{visibility:'INVITE_ONLY',venueId:{not:null}},select:{id:true}})
      await db.liveBroadcast.update({where:{id:fixture.id},data:{eventId:privateEvent.id,accessPolicy:'FREE'}})
      assert((await call(path+'/detail')).status===404,'invitation-only broadcast metadata concealed from anonymous callers')
      assert((await call(path+'/detail',attendee)).status===404,'unapproved account cannot read private broadcast')
      assert((await call(path+'/chat',attendee)).status===404,'unapproved account cannot read private chat')
      assert((await call(path+'/chat',attendee,{body:'Synthetic denied message'})).status===404,'unapproved account cannot post private chat')
      assert((await call(path+'/play',attendee,{})).status===404,'unapproved account cannot open private playback')
      assert((await call(path+'/heartbeat',attendee,{token})).status===403,'old session cannot heartbeat after private scope change')
      assert((await call('/broadcasts?mine=1&orgId='+chapel.id,attendee)).status===403,'non-manager cannot enumerate organizer broadcasts')
    }finally{await db.liveBroadcast.delete({where:{id:fixture.id}})}
  }


  const inviteEvent = await db.event.findFirstOrThrow({
    where: { visibility: 'INVITE_ONLY', venueId: { not: null } },
    select: { id: true },
  })
  const invitation = await fetch(base + '/events/' + inviteEvent.id).then((res) => res.json())
  assert(Boolean(invitation.event), 'invitation-only landing page stays reachable by direct link')
  const guestCalendar = await fetch(base + '/events/' + inviteEvent.id + '/ics')
  assert(guestCalendar.status === 401, 'anonymous users cannot export private-event venue by calendar')
  const unrelatedCalendar = await fetch(base + '/events/' + inviteEvent.id + '/ics', { headers: { Cookie: attendee } })
  assert(unrelatedCalendar.status === 403, 'signed-in but unapproved attendees cannot download exact private venue address')
  const invitationHost = await db.event.findUniqueOrThrow({
    where: { id: inviteEvent.id },
    select: { org: { select: { memberships: {
      where: { role: 'OWNER', acceptedAt: { not: null } },
      take: 1, select: { user: { select: { email: true } } },
    } } } },
  })
  const hostEmail = invitationHost.org.memberships[0]?.user.email
  assert(Boolean(hostEmail), 'invitation-only event has an accepted owner in the seed')
  const hostCookie = await auth(hostEmail!)
  const hostCalendar = await fetch(base + '/events/' + inviteEvent.id + '/ics', { headers: { Cookie: hostCookie } })
  assert(hostCalendar.status === 200, 'accepted organizer can export its private-event calendar')
  assert(
    invitation.event.venue?.mapsUrl === null && invitation.event.venue?.address === null &&
      invitation.event.venue?.lat === null && invitation.event.directionsUrl === null && invitation.event.venueId === null,
    'unauthorized invitation-only visitor receives no precise venue, map, directions or venue identifier',
  )

  // A real DRAFT must stay hidden from anonymous public API reads while its
  // authenticated organizer can still preview it. Remove the test row afterward.
  const seriesParent = await db.event.findFirstOrThrow({
    where: { orgId: chapel.id, seriesId: { not: null }, status: 'PUBLISHED' },
    select: { id: true, seriesId: true },
  })
  const draft = await db.event.create({
    data: {
      orgId: chapel.id,
      seriesId: seriesParent.seriesId,
      title: 'Private security regression event',
      slug: 'private-security-smoke-' + Date.now(),
      description: 'Development-only draft fixture.',
      categorySlug: 'community',
      startsAt: new Date(Date.now() + 86400000),
      endsAt: new Date(Date.now() + 90000000),
      status: 'DRAFT',
    },
  })
  try {
    const scopedDraft = await list(pastor, 'mine=1&orgId=' + chapel.id + '&eventId=' + draft.id)
    assert(scopedDraft.status === 200 && scopedDraft.data.items[0]?.id === draft.id,
      'accepted organizer can select its own unpublished event for private attendee management')
    const guestDraft = await fetch(base + '/events/' + draft.id)
    assert(guestDraft.status === 404, 'anonymous cannot read unpublished event details')
    const organizerDraft = await fetch(base + '/events/' + draft.id, { headers: { Cookie: pastor } })
    assert(organizerDraft.status === 200, 'accepted organizer can preview an unpublished event')
    for(const status of ['DRAFT','SCHEDULED']){
      await db.event.update({where:{id:draft.id},data:{status}})
      for(const cookie of [undefined,attendee]){
        for(const action of ['agenda','series','media','updates','comments','ics','reminder']){
          const response=await fetch(base+'/events/'+draft.id+'/'+action,{headers:cookie?{Cookie:cookie}:{}})
          assert(response.status===404,'unpublished '+status+' '+action+' denied to outsider')
        }
      }
    }
    await db.event.update({where:{id:draft.id},data:{status:'DRAFT'}})
    const draftReminder = await fetch(base + '/events/' + draft.id + '/reminder', { method: 'POST', headers: { Cookie: attendee, 'Content-Type': 'application/json' }, body: '{}' })
    assert(draftReminder.status===404,'unpublished event rejects reminder creation')
    const draftWaitlist = await fetch(base + '/events/' + draft.id + '/waitlist', { method: 'POST', headers: { Cookie: attendee, 'Content-Type': 'application/json' }, body: '{}' })
    assert(draftWaitlist.status===404,'unpublished event rejects waitlist creation')
    const guestDraftCalendar = await fetch(base + '/events/' + draft.id + '/ics')
    assert(guestDraftCalendar.status === 404, 'anonymous cannot export unpublished event calendar')
    const guestSeries = await fetch(base + '/events/' + seriesParent.id + '/series').then((response) => response.json())
    assert(!guestSeries.occurrences.some((row: { id: string }) => row.id === draft.id), 'public series list never leaks draft occurrences')
    const organizerSeries = await fetch(base + '/events/' + seriesParent.id + '/series', { headers: { Cookie: pastor } }).then((response) => response.json())
    assert(organizerSeries.occurrences.some((row: { id: string }) => row.id === draft.id), 'organizer series preview includes its own unpublished occurrence')
  } finally {
    await db.event.delete({ where: { id: draft.id } })
  }
  // Synthetic invite-only content fixture, limited to the disposable CI DB.
  if (process.env.CI === 'true' && process.env.IEVENTPLUX_ISOLATED_DB_TEST === 'yes') {
    const target = new URL(process.env.DATABASE_URL ?? 'postgresql://invalid/invalid')
    assert(['localhost','127.0.0.1'].includes(target.hostname) && target.port === '5432' && target.pathname === '/ieventplux', 'isolated privacy fixture database')
    const secret = 'CI-PRIVATE-CONTENT-' + Date.now()
    const fixture = await db.event.create({ data: {
      orgId: chapel.id, seriesId: seriesParent.seriesId, title: 'CI invitation-only landing',
      slug: 'ci-private-content-' + Date.now(), description: 'Public invitation landing fixture.',
      categorySlug: 'community', status: 'PUBLISHED', visibility: 'INVITE_ONLY',
      accessibilityInfo:secret+' accessible gate',attendanceRules:secret+' room instructions',directionsUrl:'https://example.invalid/'+secret,
      startsAt: new Date(Date.now()+172800000), endsAt: new Date(Date.now()+176400000),
    } })
    let createdFollowId: string | undefined
    let venueId:string|undefined,ticketId:string|undefined
    try {
      const venue=await db.venue.create({data:{orgId:chapel.id,name:secret+' venue',address:secret+' address',mapsUrl:'https://example.invalid/'+secret,lat:5.6,lng:-0.18,directionsNote:secret+' directions'}})
      venueId=venue.id
      await db.event.update({where:{id:fixture.id},data:{venueId}})
      await db.liveBroadcast.create({data:{eventId:fixture.id,title:secret+' private broadcast',accessPolicy:'INVITED',status:'SCHEDULED'}})
      await db.agendaItem.create({ data: { eventId: fixture.id, title: secret, startsAt: fixture.startsAt } })
      await db.eventContributor.create({ data: { eventId: fixture.id, name: secret } })
      await db.eventUpdate.create({ data: { eventId: fixture.id, orgId: chapel.id, title: secret, body: secret } })
      await db.mediaAsset.create({ data: { eventId: fixture.id, linksToEventId: fixture.id, orgId: chapel.id, kind: 'GALLERY', url: '/ci-synthetic.png', caption: secret } })
      const fixturePath = base + '/events/' + fixture.id
      const read = (action: string, cookie?: string) => fetch(fixturePath+action,{headers:cookie?{Cookie:cookie}:{}})
      const post = (action: string, cookie?: string) => fetch(fixturePath+action,{method:'POST',headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:'{}'})
      for (const cookie of [undefined, attendee]) {
        const response = await read('',cookie)
        const payload = await response.json()
        assert(response.status===200 && !JSON.stringify(payload).includes(secret) &&
          payload.event.agenda.length===0 && payload.event.contributors.length===0 &&
          payload.event.updates.length===0 && payload.event.gallery.length===0 &&
          payload.event.series===null && payload.event.seriesId===null && payload.event.broadcasts.length===0 &&
          payload.event.accessibilityInfo===null && payload.event.attendanceRules===null && payload.event.directionsUrl===null &&
          payload.event.venue?.address===null && payload.event.venue?.mapsUrl===null && payload.event.venue?.lat===null &&
          response.headers.get('cache-control')?.includes('no-store'),
          'unapproved invitation landing redacts protected relations and forbids caching')
        for (const action of ['/agenda','/series','/media','/updates','/review-digest','/waitlist','/reminder']) {
          assert((await read(action,cookie)).status===403,'unapproved viewer denied '+action)
        }
        assert((await post('/waitlist',cookie)).status===403,'unapproved viewer cannot join private waitlist')
        assert((await post('/reminder',cookie)).status===(cookie?403:401),'unapproved viewer cannot subscribe to private reminder')
      }
      const hostDetail = await read('',pastor).then(r=>r.json())
      assert(JSON.stringify(hostDetail).includes(secret),'accepted organizer sees private content')
      const rsvp = await db.rsvp.create({data:{eventId:fixture.id,userId:ama.id,name:'CI synthetic',status:'PENDING'}})
      assert((await read('/agenda',attendee)).status===403,'pending RSVP grants no content access')
      assert((await read('/ics',attendee)).status===403,'pending RSVP grants no calendar access')
      assert((await read('/comments',attendee)).status===404,'pending RSVP grants no discussion access')
      await db.rsvp.update({where:{id:rsvp.id},data:{status:'APPROVED'}})
      const approved = await read('',attendee).then(r=>r.json())
      assert(JSON.stringify(approved.event.agenda).includes(secret) &&
        JSON.stringify(approved.event.updates).includes(secret),'approved RSVP unlocks private content')
      for(const action of ['/agenda','/series','/media','/updates','/waitlist','/reminder']) {
        assert((await read(action,attendee)).status===200,'approved guest can read '+action)
      }
      const approvedCalendar=await read('/ics',attendee)
      assert(approvedCalendar.ok&&approvedCalendar.headers.get('cache-control')?.includes('no-store')&&(await approvedCalendar.text()).replace(/\r\n /g,'').includes(secret),'approved guest calendar reveals only authorized venue and is non-cacheable')
      assert((await read('/comments',attendee)).ok,'approved guest can read private discussion')
      assert((await post('/reminder',attendee)).status===200,'approved guest can subscribe to private reminder')
      const reminder = await read('/reminder',attendee)
      assert(reminder.status===200 && (await reminder.json()).active===true && reminder.headers.get('cache-control')?.includes('no-store'),'private reminder state is personalized and non-cacheable')
      // End-to-end fanout: actual notification rows, not just pure policy tests.
      const outsider = await db.user.findFirstOrThrow({where:{id:{notIn:[ama.id,chapel.ownerId]},status:'ACTIVE',deletedAt:null},orderBy:{id:'asc'}})
      const previousFollow = await db.follow.findUnique({where:{followerId_orgId:{followerId:outsider.id,orgId:chapel.id}}})
      if (!previousFollow) createdFollowId = (await db.follow.create({data:{followerId:outsider.id,orgId:chapel.id}})).id
      const posted = await fetch(fixturePath+'/updates',{method:'POST',headers:{Cookie:pastor,'Content-Type':'application/json'},body:JSON.stringify({title:secret,body:secret,important:false})})
      assert(posted.ok,'organizer posts a synthetic private update')
      const result = await posted.json()
      const notices = await db.notification.findMany({where:{link:'#/event/'+fixture.id,type:'EVENT_CHANGE'}})
      assert(notices.length===1 && notices[0].userId===ama.id && notices.every(n=>!n.title.includes(secret)&&!n.body.includes(secret)),
        'private update delivers one generic notice to approved guest and excludes unrelated follower')
      assert(result.reach?.audience===1 && result.reach?.notified===1 && result.reach?.smsQueued===0,'private update reports actual delivery reach')
      await db.rsvp.update({where:{id:rsvp.id},data:{status:'DECLINED'}})
      const afterRevocation = await fetch(fixturePath+'/updates',{method:'POST',headers:{Cookie:pastor,'Content-Type':'application/json'},body:JSON.stringify({title:secret+'-revoked',body:secret,important:false})})
      assert(afterRevocation.ok,'organizer can post another update after revocation')
      assert(await db.notification.count({where:{link:'#/event/'+fixture.id,type:'EVENT_CHANGE'}})===1,'revoked guest receives no additional private updates')
      assert((await post('/reminder',attendee)).status===403,'revoked approval prevents reminder subscription')
      assert((await post('/reminder-cancel',attendee)).status===200,'revoked guest can cancel their own reminder')
      assert((await read('/updates',attendee)).status===403,'revoked approval removes private content access')
      assert((await read('/ics',attendee)).status===403,'revoked approval removes calendar access')
      // A valid ticket grants access independently of declined RSVP, but a
      // revoked ticket must no longer disclose the precise venue.
      const tier=await db.ticketType.create({data:{eventId:fixture.id,orgId:chapel.id,name:'CI ticket',quota:2}})
      const ticket=await db.ticket.create({data:{eventId:fixture.id,ticketTypeId:tier.id,userId:ama.id,holderName:'CI guest',code:'TKT-CI-'+randomUUID(),qrSecret:'synthetic-ticket',status:'VALID'}})
      ticketId=ticket.id
      const ticketDetail=await read('',attendee).then(r=>r.json())
      assert(ticketDetail.event.venue.address===secret+' address'&&ticketDetail.event.accessibilityInfo===secret+' accessible gate'&&ticketDetail.event.broadcasts.some((b:{title:string})=>b.title===secret+' private broadcast'),'valid ticket unlocks protected invitation content')
      for(const action of ['/agenda','/series','/media','/updates','/comments','/ics','/reminder']){
        const response=await read(action,attendee)
        assert(response.ok&&response.headers.get('cache-control')?.includes('no-store'),'valid ticket can read private '+action)
      }
      await db.ticket.update({where:{id:ticket.id},data:{status:'REVOKED'}})
      const revokedDetail=await read('',attendee).then(r=>r.json())
      assert(!JSON.stringify(revokedDetail).includes(secret),'revoked ticket cannot read venue, instructions or private broadcast')
      for(const action of ['/agenda','/series','/media','/updates','/ics','/reminder'])assert((await read(action,attendee)).status===403,'revoked ticket denied '+action)
      assert((await read('/comments',attendee)).status===404,'revoked ticket denied comments')
      // Test unlisted link access and organization suspension without modifying a real customer.
      await db.event.update({where:{id:fixture.id},data:{visibility:'UNLISTED',title:'CI calendar\rATTENDEE:injected@example.org',contactEmail:'bad\rX-INJECTED:1'}})
      assert((await read('')).ok&&(await read('/agenda')).ok,'unlisted event remains reachable by share link')
      const calendar=await read('/ics',attendee)
      const calendarBody=(await calendar.text()).replace(/\r\n /g,'')
      assert(calendar.ok&&calendarBody.includes('SUMMARY:CI calendar\\nATTENDEE:injected@example.org')&&!calendarBody.includes('\r\nATTENDEE:')&&!calendarBody.includes('ORGANIZER;'),'calendar control injection escaped and invalid address omitted')
      await db.event.update({where:{id:fixture.id},data:{deletedAt:new Date()}})
      for(const action of ['', '/agenda','/series','/media','/updates','/comments','/ics','/reminder','/attendees']){
        assert((await read(action,pastor)).status===404,'soft-deleted event denied even to accepted organizer '+action)
      }
      await db.event.update({where:{id:fixture.id},data:{deletedAt:null}})
      const previousStatus=chapel.status
      try{
        await db.organization.update({where:{id:chapel.id},data:{status:'SUSPENDED'}})
        for(const action of ['', '/agenda','/series','/media','/updates','/comments','/ics','/reminder']){
          assert((await read(action,attendee)).status===404,'suspended organization public content denied '+action)
        }
        assert((await read('',pastor)).ok&&(await read('/agenda',pastor)).ok,'accepted staff retain private suspended-organization preview')
      }finally{await db.organization.update({where:{id:chapel.id},data:{status:previousStatus}})}
    } finally {
      await db.notification.deleteMany({where:{link:'#/event/'+fixture.id}})
      if(createdFollowId) await db.follow.deleteMany({where:{id:createdFollowId}})
      if(ticketId)await db.ticket.deleteMany({where:{id:ticketId}})
      await db.mediaAsset.deleteMany({where:{eventId:fixture.id}})
      await db.event.delete({where:{id:fixture.id}})
      if(venueId)await db.venue.deleteMany({where:{id:venueId}})
    }
  }

}

main().catch((err) => {
  console.error('ORG EVENT PRIVACY SMOKE FAILED:', err)
  process.exitCode = 1
}).finally(() => db.$disconnect())
