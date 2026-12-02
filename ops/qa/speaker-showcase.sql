\set ON_ERROR_STOP on
-- Fictional showcase only. Supply the ID of an existing approved QA organization.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('ieventplux-qa-speaker-showcase'));
CREATE TEMP TABLE speaker_qa_target ON COMMIT DROP AS
 SELECT id,"ownerId",city FROM "Organization"
 WHERE id=:'qa_org_id' AND id LIKE 'qa%' AND status='ACTIVE' AND "deletedAt" IS NULL AND (slug LIKE 'qa%' OR name LIKE '[DEMO]%');
DO $$ BEGIN
 IF current_user <> 'ieventplux_app' OR (SELECT count(*) FROM speaker_qa_target)<>1 THEN
  RAISE EXCEPTION 'Existing active QA organization and application role required';
 END IF;
 IF EXISTS(SELECT 1 FROM "Event" WHERE id='qa-speaker-showcase-20261202' OR slug='qa-speaker-showcase-20261202') THEN
  RAISE EXCEPTION 'QA showcase already exists; no overwrite';
 END IF;
END $$;
INSERT INTO "Event"(id,"orgId",title,slug,summary,description,"categorySlug","coverImageUrl",mode,visibility,status,city,"startsAt","endsAt","publishedAt","createdBy","updatedAt")
SELECT 'qa-speaker-showcase-20261202',id,'[QA] Future Leaders & Innovation Summit','qa-speaker-showcase-20261202','Fictional speaker showcase for testing','Explore fictional speakers, biographies, topics, portfolios and consent-controlled contact links. No real event, affiliation, booking or payment.','conference','/images/posters/business-summit.png','PHYSICAL','PUBLIC','PUBLISHED',COALESCE(city,'Accra'),now()+interval '14 days',now()+interval '14 days 4 hours',now(),"ownerId",now() FROM speaker_qa_target;
INSERT INTO "EventContributor"(id,"eventId",name,role,topic,bio,"professionalTitle",affiliation,"websiteUrl","portfolioUrl","contactConsent","contactEmail","photoUrl","startsAt","sortOrder",published,"updatedAt")
SELECT 'qa-speaker-showcase-20261202-'||v.n,'qa-speaker-showcase-20261202',v.name,v.role,v.topic,v.bio,v.title,v.affiliation,v.website,v.portfolio,v.consent,v.email,'/images/qa-speakers/speaker-'||v.n||'.svg',e."startsAt"+make_interval(hours=>v.n-1),v.n,true,now() FROM (VALUES
(1,'[QA] Dr. Amara Adjei','MAIN_SPEAKER','Purpose-driven leadership','A fictional leadership facilitator who develops mentoring programmes and helps teams translate strategy into practical action. Synthetic biography for QA.','Leadership consultant','Demo Leadership Institute','https://example.com/','https://example.com/portfolio',true,'amara@example.invalid'),
(2,'[QA] Selina Amani','GUEST_SPEAKER','Responsible digital businesses','A fictional entrepreneur and digital transformation educator exploring inclusive innovation, customer experience and ethical technology.','Digital strategy educator','Demo Innovation Lab','https://example.org/',NULL,false,NULL),
(3,'[QA] Kweku Nartey','PANELIST','Creative entrepreneurship','A fictional creative producer who mentors emerging artists and presents portfolio-building workshops.','Creative producer and mentor','Demo Creative Studio',NULL,'https://example.net/',false,NULL),
(4,'[QA] Akosua Mensa','HOST','Introductions and audience questions','A fictional event moderator and communications coach focused on public speaking and audience engagement.','Event moderator','Demo Speakers Guild',NULL,NULL,false,NULL)
) v(n,name,role,topic,bio,title,affiliation,website,portfolio,consent,email) CROSS JOIN "Event" e WHERE e.id='qa-speaker-showcase-20261202';
INSERT INTO "AgendaItem"(id,"eventId",title,description,speaker,"startsAt","endsAt","sortOrder")
SELECT 'qa-speaker-showcase-agenda-'||c."sortOrder",c."eventId",c.topic,'Fictional session for speaker-profile QA',c.name,c."startsAt",c."startsAt"+interval '45 minutes',c."sortOrder" FROM "EventContributor" c WHERE c."eventId"='qa-speaker-showcase-20261202';
DO $$ BEGIN
 IF (SELECT count(*) FROM "EventContributor" WHERE "eventId"='qa-speaker-showcase-20261202')<>4 OR (SELECT count(*) FROM "AgendaItem" WHERE "eventId"='qa-speaker-showcase-20261202')<>4 THEN RAISE EXCEPTION 'Incomplete QA showcase'; END IF;
END $$;
COMMIT;
