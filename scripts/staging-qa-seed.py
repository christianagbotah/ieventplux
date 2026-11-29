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

# Advanced QA fixtures: no real payments, outbound delivery, or live streams.
import hashlib
for key in ['gospel','conference','workshop','festival','health','church','wedding','business']:
    for j,title in enumerate(['Welcome and introduction','Main session']):
        sql.append('INSERT INTO "AgendaItem" ("id","eventId","title","startsAt","endsAt","speaker","sortOrder") SELECT '+','.join([lit(ident('agenda-'+key+'-'+str(j))),'"id"',lit('[QA] '+title),'"startsAt" + interval '+lit(str(j)+' hour'),'"startsAt" + interval '+lit(str(j+1)+' hour'),lit('QA Guest Speaker'),str(j)])+' FROM "Event" WHERE "id"='+lit(ident('event-'+key))+' ON CONFLICT ("id") DO NOTHING;')
    add('EventContributor','speaker-'+key,eventId=ident('event-'+key),name='[QA] Guest Speaker',role='GUEST_SPEAKER',topic='Synthetic session',bio='Fixture speaker; no actual appearance.',sortOrder=0,updatedAt=dt())
    add('EventInterest','interest-'+key,userId=ident('buyer'),eventId=ident('event-'+key),kind='SAVE',privacy='PRIVATE')
    add('Comment','comment-'+key,eventId=ident('event-'+key),userId=ident('friend'),body='[QA] Sample discussion for testing the event interface.',status='VISIBLE')
for key,product_name,status,qty in [('craft','Gift box','REQUESTED',2),('tech','USB cable','ACKNOWLEDGED',1),('event','Event badge','DECLINED',3)]:
    v=ident('variant-'+key+'-1'); price=1500; total=qty*price
    selection={'items':[{'variantId':v,'quantity':qty,'expectedUnitPriceMinor':price}],'total':total}
    fingerprint=hashlib.sha256(json.dumps(selection,separators=(',',':')).encode()).hexdigest()
    items=[{'variantId':v,'sku':'QA-'+key.upper()+'-1','variantTitle':'Standard','productId':ident('product-'+key+'-1'),'productName':'[QA] '+product_name,'quantity':qty,'unitPriceMinor':price,'lineMinor':total,'currency':'GHS'}]
    add('MarketplacePurchaseRequest','purchase-'+key,storeId=ident('store-'+key),buyerId=ident('buyer'),requestKey=ident('purchase-key-'+key),fingerprint=fingerprint,currency='GHS',totalMinor=total,unitCount=qty,items=json.dumps(items),status=status)
for i,(community,status) in enumerate([('Accra','REQUESTED'),('Tema','QUOTED'),('Kumasi','QUOTE_ACCEPTED'),('Ho','DECLINED')]):
    q={'quoteMinor':12500,'quoteNote':'[QA] Non-binding sample quote; do not pay.','quoteExpiresAt':dt(0,23)} if status in ('QUOTED','QUOTE_ACCEPTED') else {}
    add('ServiceEnquiry','enquiry-'+str(i),providerId=ident('provider-'+str(i)),customerId=ident('buyer'),requestKey=ident('enquiry-key-'+str(i)),description='[QA] Synthetic service enquiry; no actual booking.',community=community,status=status,updatedAt=dt(),**q)
start=(now+timedelta(days=2)).replace(second=0,microsecond=0)
add('ServiceAppointment','appointment',enquiryId=ident('enquiry-2'),startsAt=start.isoformat(),endsAt=(start+timedelta(hours=1)).isoformat(),status='REQUESTED',updatedAt=dt())
for k,ev,status in [('creative','workshop','OPEN'),('community','health','DRAFT')]:
    add('EventCompetition','competition-'+k,eventId=ident('event-'+ev),title='[QA] '+k.title()+' Awards',description='Synthetic free-voting contest. No prizes or charges.',status=status,votingMethod='FREE',resultsVisibility='LIVE',votingStartsAt=dt(-1 if status=='OPEN' else 1),votingEndsAt=dt(7),openedAt=dt() if status=='OPEN' else None,createdBy=ident('organizer'),updatedAt=dt())
    for i,cat in enumerate(['Community impact','Creative achievement']):
        ck=k+'-'+str(i)
        add('CompetitionCategory','award-category-'+ck,competitionId=ident('competition-'+k),title='QA '+cat,position=i)
        for j in range(3):
            add('CompetitionNominee','nominee-'+ck+'-'+str(j),categoryId=ident('award-category-'+ck),name='[QA] Nominee '+str(j+1),bio='Synthetic candidate.',position=j)
        if status=='OPEN':
            for j,u in enumerate(['buyer','friend','seller']):
                add('CompetitionVote','vote-'+ck+'-'+u,competitionId=ident('competition-'+k),categoryId=ident('award-category-'+ck),nomineeId=ident('nominee-'+ck+'-'+str(j%2)),userId=ident(u))
for k in ['conference','church']:
    add('LiveBroadcast','broadcast-'+k,eventId=ident('event-'+k),title='[QA] Scheduled broadcast',description='Synthetic scheduled stream; no live media or ingest key.',accessPolicy='FREE',status='SCHEDULED',createdById=ident('organizer'))
for k,user,title in [('seller-request','seller','Sample purchase request'),('provider-enquiry','provider','Sample service enquiry'),('buyer-quote','buyer','Sample service quotation')]:
    add('Notification','notice-'+k,userId=ident(user),type='SYSTEM',title='[QA] '+title,body='Sample in-app notification only; no external delivery.')

sql.append('COMMIT;')
# All database writes are atomic and use only reserved QA identifiers.
db('\n'.join(sql))
tables=['User','Organization','Event','TicketType','Order','Ticket','MarketplaceStore','MarketplaceProduct','MarketplaceVariant','ServiceProviderProfile','EventUpdate','Follow','DirectMessage','Notification','AgendaItem','EventContributor','EventInterest','Comment','MarketplacePurchaseRequest','ServiceEnquiry','ServiceAppointment','EventCompetition','CompetitionCategory','CompetitionNominee','CompetitionVote','LiveBroadcast']
print(db('SELECT '+','.join('(SELECT count(*) FROM "'+t+'" WHERE id LIKE '+lit(prefix+'%')+') AS "'+t+'"' for t in tables)+';'))
print('QA fixture counts in order:',', '.join(tables))
print('QA sample meetings:',db('SELECT count(*) FROM "PersonalMeeting" WHERE id LIKE '+lit('personal-'+prefix+'%')+';').strip())
print('Credentials stored privately; no password printed.')

