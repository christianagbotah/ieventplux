#!/usr/bin/env python3
"""Additive QA-only staging fixtures; never use the development seed on shared staging.
Requires explicit staging authorization, loopback PostgreSQL, private credentials file.
No external messages, payment attempts, financial journals, administrator users or live broadcasts.
"""
import argparse, crypt, json, os, pathlib, secrets, subprocess, urllib.parse
from datetime import datetime, timedelta, timezone
p=argparse.ArgumentParser()
p.add_argument('--env',required=True);p.add_argument('--credentials',required=True)
p.add_argument('--psql',default='psql');p.add_argument('--apply-staging-qa',action='store_true')
a=p.parse_args()
assert a.apply_staging_qa, 'Explicit staging QA authorization required'
url=urllib.parse.urlsplit(next(s.split('=',1)[1].strip('"\'') for s in pathlib.Path(a.env).read_text().splitlines() if s.startswith('DATABASE_URL=')))
assert url.scheme.startswith('postgres') and url.hostname in ('localhost','127.0.0.1') and url.path=='/ieventplux'
env=dict(os.environ,PGHOST=url.hostname,PGPORT=str(url.port or 5432),PGDATABASE=url.path[1:],PGUSER=urllib.parse.unquote(url.username),PGPASSWORD=urllib.parse.unquote(url.password or ''))
def db(sql):return subprocess.check_output([a.psql,'-X','-v','ON_ERROR_STOP=1','-At'],input=sql,text=True,env=env)
prefix='qa-ievx-v1-'
def ident(key):return prefix+key
def lit(v):
 if v is None:return 'NULL'
 if isinstance(v,bool):return 'TRUE' if v else 'FALSE'
 if isinstance(v,int):return str(v)
 return "'"+str(v).replace("'","''")+"'"
def ins(table,values,conflict='id'):
 fields=','.join('"'+k+'"' for k in values)
 conflict=','.join('"'+k+'"' for k in conflict.split(','))
 return 'INSERT INTO "'+table+'" ('+fields+') VALUES ('+','.join(lit(v) for v in values.values())+') ON CONFLICT ('+conflict+') DO NOTHING;'
users=[('organizer','QA Organizer'),('buyer','QA Attendee'),('seller','QA Seller'),('friend','QA Friend'),('provider','QA Service Provider')]
f=pathlib.Path(a.credentials)
if not f.exists():
 assert db('SELECT count(*) FROM "User" WHERE id LIKE '+lit(prefix+'%')+';').strip()=='0','Existing QA identities require their original credentials file'
 fd=os.open(f,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'w') as out:json.dump({k:{'email':k+'@qa.ieventplux.invalid','password':secrets.token_urlsafe(18)} for k,_ in users},out)
assert f.stat().st_mode & 0o077==0
creds=json.loads(f.read_text())
now=datetime.now(timezone.utc)
def dt(days=0,hours=0):return (now+timedelta(days=days,hours=hours)).isoformat()
sql=['BEGIN;',"SET LOCAL lock_timeout='5s';","SET LOCAL statement_timeout='45s';","SELECT pg_advisory_xact_lock(824112026);"]
def add(t,k,**fields):sql.append(ins(t,dict(id=ident(k),**fields)))
for key,name in users:
 c=creds[key];assert c['email']==key+'@qa.ieventplux.invalid'
 # Refuse collision with a non-QA account.
 sql.append('DO $$ BEGIN IF EXISTS (SELECT 1 FROM "User" WHERE email='+lit(c['email'])+' AND id<>'+lit(ident(key))+') THEN RAISE EXCEPTION \'QA email collision\'; END IF; END $$;')
 add('User',key,email=c['email'],displayName=name,passwordHash=crypt.crypt(c['password'],crypt.mksalt(crypt.METHOD_BLOWFISH,rounds=1024)),role='USER',country='GH',city='Accra',emailVerifiedAt=dt(),notifPrefs='{"email":false,"sms":false,"push":false,"marketing":false}',updatedAt=dt())
for i,(slug,name,icon) in enumerate([('church-service','Church Service','church'),('concert','Concert','music'),('conference','Conference','presentation'),('workshop','Workshop','wrench'),('bootcamp','Bootcamp','code'),('wedding','Wedding','heart'),('community','Community','users'),('ministry','Ministry','sparkles'),('festival','Festival','party-popper'),('sports-health','Sports & Health','activity')]):
 sql.append(ins('Category',dict(id=ident('cat-'+slug),slug=slug,name=name,icon=icon,sortOrder=i+1),conflict='slug'))
for k,name in [('culture','QA Culture & Events'),('tech','QA Learning Hub'),('community','QA Community Circle')]:
 add('Organization','org-'+k,name=name,slug='qa-'+k+'-2026',ownerId=ident('organizer'),orgType='ORGANIZATION',description='Synthetic QA organizer. No real event or commercial service.',city='Accra',status='ACTIVE',verifiedAt=dt(),updatedAt=dt())
 add('Membership','membership-'+k,orgId=ident('org-'+k),userId=ident('organizer'),role='OWNER',acceptedAt=dt())
events=[('gospel','culture','Gospel Night','concert','gospel-concert','Accra','PHYSICAL',3),('conference','tech','Technology Conference','conference','tech-bootcamp','Kumasi','HYBRID',7),('workshop','tech','Creative Workshop','workshop','youth-workshop','Tema','VIRTUAL',5),('festival','culture','Food Festival','festival','food-festival','Accra','PHYSICAL',10),('health','community','Community Health Walk','sports-health','health-walk','Ho','PHYSICAL',12),('church','community','Community Worship','church-service','prayer-night','Accra','HYBRID',4),('wedding','culture','Bridal Showcase','wedding','wedding-expo','Takoradi','PHYSICAL',14),('business','tech','Business Skills Summit','conference','business-summit','Accra','HYBRID',18)]
for i,(key,org,title,cat,poster,city,mode,days) in enumerate(events):
 add('Event','event-'+key,orgId=ident('org-'+org),title='[QA] '+title,slug='qa-'+key+'-2026',summary='Sample event for UI and workflow testing only.',description='Synthetic QA record. Not a real event. No payment or attendance is required.',categorySlug=cat,tags='["QA","sample"]',coverImageUrl='/images/posters/'+poster+'.png',mode=mode,visibility='PUBLIC',status='PUBLISHED',city=city,startsAt=dt(days),endsAt=dt(days,3),publishedAt=dt(),createdBy=ident('organizer'),isFeatured=i<3,updatedAt=dt())
 add('TicketType','tier-'+key,eventId=ident('event-'+key),orgId=ident('org-'+org),name='QA Free admission',kind=mode,priceMinor=0,quota=100,soldCount=1 if i<3 else 0)
 add('EventUpdate','update-'+key,eventId=ident('event-'+key),orgId=ident('org-'+org),title='[QA] Sample event announcement',body='Fixture announcement for testing the event feed.',important=False)
 if i<3:
  add('Order','order-'+key,reference='QA-ORD-'+key.upper(),orgId=ident('org-'+org),eventId=ident('event-'+key),userId=ident('buyer'),buyerName='QA Attendee',buyerEmail=creds['buyer']['email'],kind='FREE',status='PAID',paidAt=dt(),updatedAt=dt())
  add('OrderItem','item-'+key,orderId=ident('order-'+key),ticketTypeId=ident('tier-'+key),qty=1,unitPriceMinor=0,lineTotalMinor=0)
  add('Ticket','ticket-'+key,eventId=ident('event-'+key),ticketTypeId=ident('tier-'+key),orderId=ident('order-'+key),userId=ident('buyer'),holderName='QA Attendee',holderEmail=creds['buyer']['email'],code='TKT-'+secrets.token_hex(7).upper(),qrSecret='TKT-'+secrets.token_hex(7).upper(),status='VALID',seatInfo='QA Free admission')
for key,name,cat in [('craft','QA Crafts & Gifts','Arts and crafts'),('tech','QA Digital Accessories','Electronics'),('event','QA Event Supplies','Event supplies')]:
 add('MarketplaceStore','store-'+key,slug='qa-store-'+key,name=name,ownerId=ident('seller'),category=cat,description='Synthetic catalogue. Do not make real purchases.',city='Accra',status='ACTIVE',updatedAt=dt())
 for j in range(1,5):
  k=key+'-'+str(j)
  names={'craft':['Gift box','Canvas tote','Decorative basket','Notebook'],'tech':['USB cable','Phone stand','Mouse pad','Laptop sleeve'],'event':['Event badge','Table number','Decorative ribbon','Reusable cup']}
  add('MarketplaceProduct','product-'+k,storeId=ident('store-'+key),slug='qa-'+k,name='[QA] '+names[key][j-1],category=cat,description='Sample catalogue item; no real stock or payment.',status='ACTIVE',updatedAt=dt())
  add('MarketplaceVariant','variant-'+k,storeId=ident('store-'+key),productId=ident('product-'+k),sku='QA-'+k.upper(),title='Standard',priceMinor=j*1500,stockOnHand=20+j,updatedAt=dt())
for i,(cat,community) in enumerate([('PHOTOGRAPHY','Accra'),('CLEANING','Tema'),('EVENT_EQUIPMENT','Kumasi'),('CARPENTRY','Ho')]):
 add('ServiceProviderProfile','provider-'+str(i),ownerId=ident('provider'),category=cat,country='GH',community=community,displayName='[QA] '+cat.replace('_',' ').title(),serviceDescription='Sample directory listing only, no actual service or dispatch.',reviewStatus='APPROVED',published=True,jurisdictionApproved=True,availabilityState='OFFLINE',updatedAt=dt())
for k,visibility,kind,waiting in [('public-video','PUBLIC','VIDEO',False),('public-voice','PUBLIC','VOICE',True),('private-video','PRIVATE','VIDEO',True)]:
 mid='personal-'+ident(k)
 sql.append(ins('PersonalMeeting',dict(id=mid,hostId=ident('organizer'),title='[QA] '+k.replace('-',' ').title(),visibility=visibility,kind=kind,status='SCHEDULED',scheduledAt=dt(1),waitingRoom=waiting,updatedAt=dt())))
 for u in ['organizer','buyer']:
  sql.append(ins('PersonalMeetingMember',dict(meetingId=mid,userId=ident(u),status='ADMITTED',waitingStatus='NONE'),conflict='meetingId,userId'))
for k in ['culture','tech','community']:
 add('Follow','follow-'+k,followerId=ident('buyer'),orgId=ident('org-'+k))
add('Follow','follow-friend',followerId=ident('buyer'),userId=ident('friend'))
low,high=sorted([ident('buyer'),ident('friend')])
add('DirectConversation','conversation',participantLowId=low,participantHighId=high,requesterId=ident('buyer'),status='ACCEPTED',updatedAt=dt())
for i,(sender,body) in enumerate([('friend','[QA] Hello! Ready to test iEventPlux?'),('buyer','[QA] Yes, let us test the meeting and ticket screens.'),('friend','[QA] Great. This is a synthetic conversation.')]):
 add('DirectMessage','message-'+str(i),conversationId=ident('conversation'),senderId=ident(sender),clientKey='qa-ievx-v1-message-'+str(i),body=body)
for i,(kind,title,body) in enumerate([('SYSTEM','Welcome to QA','This is an isolated sample account.'),('TICKET_ISSUED','QA free ticket ready','Your sample ticket is available in Tickets.'),('FOLLOW','QA social activity','Sample following activity.'),('EVENT_CHANGE','QA event update','A sample event announcement is available.')]):
 add('Notification','notice-'+str(i),userId=ident('buyer'),type=kind,title='[QA] '+title,body=body)
sql.append('COMMIT;')
# All database writes are atomic and use only reserved QA identifiers.
db('\n'.join(sql))
tables=['User','Organization','Event','TicketType','Order','Ticket','MarketplaceStore','MarketplaceProduct','MarketplaceVariant','ServiceProviderProfile','EventUpdate','Follow','DirectMessage','Notification']
print(db('SELECT '+','.join('(SELECT count(*) FROM "'+t+'" WHERE id LIKE '+lit(prefix+'%')+') AS "'+t+'"' for t in tables)+';'))
print('QA fixture counts in order:',', '.join(tables))
print('QA sample meetings:',db('SELECT count(*) FROM "PersonalMeeting" WHERE id LIKE '+lit('personal-'+prefix+'%')+';').strip())
print('Credentials stored privately; no password printed.')

