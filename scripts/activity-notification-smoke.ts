import { randomBytes, createHash } from 'node:crypto'
import { db } from '../src/lib/db'
import { createExpoPushTransport, discoverPushDeliveries, processPushDeliveries, type PushTransport } from '../src/server/services/push-delivery'
if (process.env.CI !== 'true' || process.env.NODE_ENV === 'production' || process.env.IEVENTPLUX_ISOLATED_DB_TEST !== 'yes') throw new Error('Isolated development DB required.')
const database = new URL(process.env.DATABASE_URL ?? '')
if (!['localhost','127.0.0.1'].includes(database.hostname)||database.port!=='5432'||database.pathname!=='/ieventplux') throw new Error('Unexpected test database.')
const base = 'http://localhost:3000/api/v1'
const assert = (value: unknown, message: string) => { if (!value) throw new Error(message); console.log('PASS ' + message) }
async function session(userId: string) {
 const token = randomBytes(32).toString('base64url')
 await db.session.create({data:{userId,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+600000)}})
 return 'ievx_session='+token
}
async function call(path: string, cookie: string, body?: object) {
 const response = await fetch(base+path,{method:body?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json','x-forwarded-for':'192.0.2.70'},body:body?JSON.stringify(body):undefined})
 return {response,data:await response.json()}
}
const registeredKeys: string[] = []
async function install(cookie: string, expectedUserId: string) {
 const installationKey = randomBytes(32).toString('base64url')
 const keyHash = createHash('sha256').update(installationKey).digest('hex')
 registeredKeys.push(keyHash)
 const token = 'ExpoPushToken['+randomBytes(32).toString('hex')+']'
 const result = await call('/notifications/devices',cookie,{
  installationKey,providerToken:token,platform:'ANDROID',permissionGranted:true,expectedUserId,enableAccountPush:true,
 })
 assert(result.response.ok&&result.data.registered===true&&result.data.deliveryEnabled===false,'synthetic installation registered without delivery claim')
 return {token,keyHash}
}

async function fakePushFor(notice: {id:string}, device: Awaited<ReturnType<typeof install>>, label: string) {
 const sends: string[] = []
 const transport: PushTransport = {
  send: async (token,ttl)=>{
   if (!(ttl>0&&ttl<=300)) throw new Error('Unexpected push TTL')
   sends.push(token)
   return {kind:'accepted',ticketId:'activity-fixture-ticket'}
  },
  receipts: async ()=>({}),
 }
 await Promise.all([discoverPushDeliveries(),discoverPushDeliveries()])
 await Promise.all([processPushDeliveries(transport),processPushDeliveries(transport)])
 const rows = await db.pushDelivery.findMany({where:{notificationId:notice.id}})
 assert(rows.length===1&&rows[0]?.installationKeyHash===device.keyHash&&rows[0]?.status==='ACCEPTED',
  label+' became one accepted ledger entry for its intended installation')
 assert(sends.length===1&&sends[0]===device.token,label+' submitted once to the intended fake provider token')
}

async function main() {
 assert(createExpoPushTransport()===null,'live push transport disabled in CI')
 // The worker discovers globally; abort before fixture setup if a previous
 // suite left a device behind, rather than consume another fixture's notices.
 assert(await db.pushInstallation.count()===0,'fixture starts with an isolated empty push registry')
 const key=randomBytes(8).toString('hex')
 const make=(name:string)=>db.user.create({data:{email:name+'-'+key+'@example.invalid',displayName:name,passwordHash:'synthetic-no-login'}})
 const [actor,target,other]=await Promise.all([make('Follower'),make('Recipient'),make('Unrelated')])
 const [a,b,c]=await Promise.all([session(actor.id),session(target.id),session(other.id)])
 const recipientDevice=await install(b,target.id)
 const outsiderDevice=await install(c,other.id)
 const follow=()=>call('/social/follow',a,{userId:target.id})
 const results=await Promise.all([follow(),follow(),follow()])
 assert(results.every(r=>r.response.ok),'concurrent follow requests succeed')
 const inbox=await call('/notifications',b)
 assert(inbox.data.unread===1&&inbox.data.items.length===1&&inbox.data.items[0].type==='FOLLOW','exactly one durable follower alert')
 assert((inbox.response.headers.get('cache-control')??'').includes('no-store'),'notification history is private no-store')
 const id=inbox.data.items[0].id
 await fakePushFor({id},recipientDevice,'Follower activity')
 assert(await db.pushDelivery.count({where:{notificationId:id,installationKeyHash:outsiderDevice.keyHash}})===0,'unrelated registered device did not receive follower push')
 assert((await call('/notifications',c)).data.items.length===0,'unrelated user cannot see follower alert')
 assert((await call('/notifications',c,{id})).response.status===404,'foreign notification acknowledgement is rejected')
 assert((await call('/notifications?expectedUserId='+target.id,c)).response.status===409,'stale account inbox read is rejected')
 assert((await call('/notifications',b,{all:true,expectedUserId:other.id})).response.status===409,'stale account mark-all rejected')
 assert((await call('/notifications',b,{all:true,id})).response.status===400,'ambiguous acknowledgement rejected')
 assert((await call('/notifications',b)).data.unread===1,'unrelated user cannot mark recipient alert read')
 const marked=await call('/notifications',b,{id,expectedUserId:target.id})
 assert(marked.response.ok&&marked.data.unread===0,'acknowledgement returns authoritative unread count')
 assert((await call('/notifications',b,{id})).response.ok,'repeat acknowledgement is idempotent')
 assert((await call('/notifications',b)).data.unread===0,'recipient read status persists')
 await call('/social/unfollow',a,{userId:target.id})
 await follow()
 assert((await call('/notifications',b)).data.items.length===1,'immediate refollow does not spam recipient')
 await db.userMute.create({data:{muterId:target.id,mutedId:other.id}})
 assert((await call('/social/follow',c,{userId:target.id})).response.ok,'muted account can follow')
 assert((await call('/notifications',b)).data.items.length===1,'muted sender cannot generate follow alert')
 const owner=await make('Organizer')
 const org=await db.organization.create({data:{ownerId:owner.id,name:'Synthetic push organizer',slug:'activity-org-'+key,status:'ACTIVE'}})
 const ownerCookie=await session(org.ownerId)
 const organizerDevice=await install(ownerCookie,org.ownerId)
 const start=new Date(Date.now()+86400000)
 const event=await db.event.create({data:{orgId:org.id,title:'Activity smoke '+key,slug:'activity-smoke-'+key,description:'Synthetic',categorySlug:'community',status:'PUBLISHED',visibility:'PUBLIC',startsAt:start,endsAt:new Date(+start+3600000)}})
 const ticket=await db.ticketType.create({data:{orgId:org.id,eventId:event.id,name:'Free RSVP',quota:2}})
 const result=await call('/orders',a,{eventId:event.id,items:[{ticketTypeId:ticket.id,qty:1}]})
 assert(result.response.ok,'synthetic ticket order created')
 const reference=result.data.orderReference
 const receipt=await call('/orders/'+reference+'?expectedUserId='+actor.id,a)
 assert(receipt.response.ok&&receipt.data.order.reference===reference&&receipt.response.headers.get('cache-control')?.includes('no-store'),'buyer reads exact private receipt')
 assert((await call('/orders/'+reference+'?expectedUserId='+other.id,a)).response.status===409,'stale account cannot retrieve receipt')
 assert((await call('/orders/'+reference,c)).response.status===403,'unrelated account cannot retrieve receipt')
 const orderStamp=new Date(Date.now()+30000)
 const extra=Array.from({length:52},(_,i)=>({id:'order-'+key+'-'+String(i).padStart(2,'0'),reference:'CI-'+key+'-'+i,orgId:org.id,eventId:event.id,userId:actor.id,buyerName:'Synthetic buyer',buyerEmail:actor.email!,createdAt:orderStamp}))
 await db.order.createMany({data:extra})
 const firstOrders=await call('/orders?pageSize=20&expectedUserId='+actor.id,a)
 assert(firstOrders.response.ok&&firstOrders.data.items.length===20&&firstOrders.data.hasMore&&firstOrders.response.headers.get('cache-control')?.includes('no-store'),'private order list is bounded and non-cacheable')
 const allOrders=new Set<string>(firstOrders.data.items.map((x:{id:string})=>x.id))
 await db.order.create({data:{...extra[0]!,id:'new-order-'+key,reference:'NEW-'+key,createdAt:new Date(+orderStamp+1000)}})
 let cursor=firstOrders.data.nextCursor
 assert((await call('/orders?before='+encodeURIComponent(cursor),c)).response.status===400,'foreign order cursor rejected')
 for(let i=0;cursor&&i<5;i++){
  const older=await call('/orders?pageSize=20&before='+encodeURIComponent(cursor),a)
  assert(older.response.ok&&older.data.items.length<=20,'older order page bounded')
  for(const item of older.data.items){assert(!allOrders.has(item.id),'older order page contains no duplicate');allOrders.add(item.id)}
  cursor=older.data.nextCursor
 }
 assert(!cursor&&extra.every(x=>allOrders.has(x.id))&&allOrders.size===53,'new insertion does not shift order history or hide older records')
 assert((await call('/orders?expectedUserId='+other.id,a)).response.status===409,'stale order list scope rejected')
 assert((await call('/orders?pageSize=1.5',a)).response.status===400,'fractional order size rejected')
 const alert=await db.notification.findFirst({where:{userId:org.ownerId,type:'ORDER_CREATED',body:{contains:event.title}}})
 assert(alert&&alert.link?.includes(event.id),'organizer receives reservation alert with event destination')
 await fakePushFor(alert!,organizerDevice,'Ticket order activity')
 assert((await call('/notifications',ownerCookie)).data.items.some((n:{id:string})=>n.id===alert?.id),'organizer can retrieve order alert')
 assert(!(await call('/notifications',c)).data.items.some((n:{id:string})=>n.id===alert?.id),'outsider cannot retrieve reservation alert')
 // Same timestamp forces the secondary ID ordering; a new alert must not shift older pages.
 const stamp=new Date(Date.now()+60000)
 await db.notification.createMany({data:Array.from({length:25},(_,i)=>({id:'page-'+key+'-'+String(i).padStart(2,'0'),userId:target.id,type:'SYSTEM',title:'Synthetic history',body:'History',createdAt:stamp}))})
 const first=await call('/notifications?pageSize=20',b)
 assert(first.data.items.length===20&&typeof first.data.nextCursor==='string','history exposes a private next cursor')
 await db.notification.create({data:{userId:target.id,type:'SYSTEM',title:'Newest synthetic alert',body:'History',createdAt:new Date(+stamp+1000)}})
 const older=await call('/notifications?pageSize=20&before='+encodeURIComponent(first.data.nextCursor),b)
 assert(older.response.ok&&older.data.items.length===6&&!older.data.items.some((n:{id:string})=>first.data.items.some((x:{id:string})=>x.id===n.id)),'new alert does not shift the older cursor page')
 assert((await call('/notifications?before='+encodeURIComponent(first.data.nextCursor),c)).response.status===400,'another account cannot use private history cursor')
 assert((await call('/notifications?page=1.5',b)).response.status===400,'invalid fractional page rejected')
 const requested=await call('/direct-messages',a,{action:'request',expectedUserId:actor.id,userId:target.id})
 const conversationId=requested.data.conversation?.id
 assert(requested.response.ok&&typeof conversationId==='string','synthetic private conversation opened')
 const accepted=await call('/direct-messages',b,{action:'accept',expectedUserId:target.id,id:conversationId})
 assert(accepted.response.ok,'synthetic private conversation accepted')
 const requestNotice=await db.notification.findFirstOrThrow({where:{userId:target.id,type:'DIRECT_REQUEST',link:'#/messages/'+conversationId}})
 assert((await call('/notifications',b,{id:requestNotice.id,expectedUserId:target.id})).response.ok,'request alert acknowledged before messaging fixture')
 const sent=await call('/direct-messages',a,{action:'send',expectedUserId:actor.id,id:conversationId,clientKey:randomBytes(24).toString('hex'),body:'Synthetic private message'})
 assert(sent.response.ok,'synthetic private message sent')
 const message=await db.notification.findFirstOrThrow({where:{userId:target.id,type:'DIRECT_MESSAGE',link:'#/messages/'+conversationId}})
 await fakePushFor(message,recipientDevice,'Private message activity')
 const ringing=await call('/direct-calls',a,{action:'start',expectedUserId:actor.id,conversationId,kind:'VOICE',clientKey:randomBytes(24).toString('hex')})
 assert(ringing.response.ok&&ringing.data.call.status==='RINGING','synthetic private call invitation created')
 const callNotice=await db.notification.findFirstOrThrow({where:{userId:target.id,type:'DIRECT_CALL_INVITE',link:'#/messages/'+conversationId}})
 await fakePushFor(callNotice,recipientDevice,'Private call activity')
 assert(await db.pushDelivery.count({where:{notificationId:{in:[id,alert!.id,message.id,callNotice.id]},installationKeyHash:outsiderDevice.keyHash}})===0,
  'unrelated registered device did not receive any fixture activity')
 console.log('ACTIVITY_NOTIFICATION_SMOKE_PASS')
}
main().finally(async ()=>{
 try {
  if(registeredKeys.length)await db.pushInstallation.deleteMany({where:{keyHash:{in:registeredKeys}}})
 }finally{await db.$disconnect()}
}).catch(err=>{console.error(err);process.exitCode=1})
