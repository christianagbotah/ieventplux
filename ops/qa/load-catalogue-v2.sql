\set ON_ERROR_STOP on
-- Explicit synthetic read-only Shop catalogue. No provider, customer, order, payout or outbox mutations.
-- Required psql vars: expected_database, qa_mode (isolated or public-pilot), qa_origin, qa_manifest.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('ieventplux-qa-catalogue-v2'));
SELECT set_config('ieventplux.qa_expected_db', :'expected_database', true),
       set_config('ieventplux.qa_catalogue_mode', :'qa_mode', true),
       set_config('ieventplux.qa_catalogue_origin', :'qa_origin', true);
CREATE TEMP TABLE qa_catalogue_v2_manifest (data jsonb NOT NULL) ON COMMIT DROP;
INSERT INTO qa_catalogue_v2_manifest VALUES (:'qa_manifest'::jsonb);
DO $guard$
DECLARE mode text:=current_setting('ieventplux.qa_catalogue_mode');
BEGIN
 IF current_user <> 'ieventplux_app' OR current_database() <> current_setting('ieventplux.qa_expected_db') THEN
   RAISE EXCEPTION 'QA_CATALOGUE_TARGET_MISMATCH';
 END IF;
 IF mode='isolated' THEN
   IF current_database() !~ '^(ievx_fixture_ci_|ievx_qa_catalogue_)' THEN RAISE EXCEPTION 'QA_CATALOGUE_ISOLATED_DB_REQUIRED'; END IF;
   IF current_setting('ieventplux.qa_catalogue_origin') <> 'https://qa.example.invalid' THEN RAISE EXCEPTION 'QA_CATALOGUE_ISOLATED_ORIGIN_REQUIRED'; END IF;
 ELSIF mode='public-pilot' THEN
   IF current_setting('ieventplux.qa_catalogue_origin') <> 'https://ieventplux.lightworldtech.com' THEN RAISE EXCEPTION 'QA_CATALOGUE_PILOT_ORIGIN_REQUIRED'; END IF;
 ELSE RAISE EXCEPTION 'QA_CATALOGUE_MODE_REQUIRED';
 END IF;
 IF EXISTS(SELECT 1 FROM "User" WHERE id LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "MarketplaceStore" WHERE id LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "MarketplaceProduct" WHERE id LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "MarketplaceVariant" WHERE id LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "MarketplaceStockMovement" WHERE id LIKE 'qa-ievx-v1-catalog-v2-%') THEN
    RAISE EXCEPTION 'QA_CATALOGUE_V2_ALREADY_EXISTS';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM qa_catalogue_v2_manifest WHERE jsonb_typeof(data)='object'
   AND jsonb_array_length(data->'stores')=6 AND jsonb_array_length(data->'products')=12)
 THEN RAISE EXCEPTION 'QA_CATALOGUE_MANIFEST_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM qa_catalogue_v2_manifest m CROSS JOIN LATERAL jsonb_array_elements(m.data->'products') p
  WHERE jsonb_array_length(p->'images')<>7 OR jsonb_typeof(p->'specifications') <> 'object'
    OR (SELECT count(DISTINCT img) FROM jsonb_array_elements_text(p->'images') img)<>7
    OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p->'images') img
      WHERE img !~ '^images/qa-catalogue-v2/[a-z0-9-]+/0[1-7]\.jpg$'))
 THEN RAISE EXCEPTION 'QA_CATALOGUE_GALLERY_INVALID'; END IF;
END $guard$;
-- Non-login, suspended synthetic owners: no verified contact, provider or payout details.
INSERT INTO "User"(id,email,"passwordHash","displayName",city,status,"notifPrefs","updatedAt")
SELECT 'qa-ievx-v1-catalog-v2-owner-'||(s->>'key'),
 'catalog-v2-'||(s->>'key')||'@qa.ieventplux.invalid','QA_CATALOGUE_NO_LOGIN',
 '[DEMO] '||(s->>'name')||' Owner',s->>'city','SUSPENDED',
 '{"email":false,"sms":false,"push":false,"marketing":false}',now()
FROM qa_catalogue_v2_manifest m CROSS JOIN LATERAL jsonb_array_elements(m.data->'stores') s;
INSERT INTO "MarketplaceStore"(id,slug,"ownerId",name,tagline,category,description,country,city,currency,status,"verificationState","updatedAt")
SELECT 'qa-ievx-v1-catalog-v2-store-'||(s->>'key'),'qa-v2-'||(s->>'key'),
 'qa-ievx-v1-catalog-v2-owner-'||(s->>'key'),'[DEMO] '||(s->>'name'),'QA display only — not for sale',
 s->>'category','Fictional QA catalogue. Products, prices, inventory and illustrations are synthetic. No purchase requests, checkout, delivery or settlement.','GH',s->>'city','GHS','ACTIVE','UNVERIFIED',now()
FROM qa_catalogue_v2_manifest m CROSS JOIN LATERAL jsonb_array_elements(m.data->'stores') s;
INSERT INTO "MarketplaceProduct"(id,"storeId",slug,name,"shortDesc",description,brand,category,"productKind",status,specifications,images,"updatedAt")
SELECT 'qa-ievx-v1-catalog-v2-product-'||(p->>'key'),'qa-ievx-v1-catalog-v2-store-'||(p->>'store'),'qa-v2-'||(p->>'key'),
 '[DEMO] '||(p->>'name'),'Synthetic QA display only — not for sale.',
 (p->>'description')||' This is fictional demonstration stock, not a real product or offer. Images are synthetic illustrations.',
 'iEventPlux Demo',p->>'category','GOODS','ACTIVE',(p->'specifications')::text,
 (SELECT jsonb_agg(current_setting('ieventplux.qa_catalogue_origin')||'/'||img ORDER BY ord)::text
   FROM jsonb_array_elements_text(p->'images') WITH ORDINALITY AS image(img,ord)),now()
FROM qa_catalogue_v2_manifest m CROSS JOIN LATERAL jsonb_array_elements(m.data->'products') p;
INSERT INTO "MarketplaceVariant"(id,"storeId","productId",sku,title,"priceMinor","currency","stockOnHand","optionValues","updatedAt")
SELECT 'qa-ievx-v1-catalog-v2-variant-'||(p->>'key')||'-'||v,
 'qa-ievx-v1-catalog-v2-store-'||(p->>'store'),'qa-ievx-v1-catalog-v2-product-'||(p->>'key'),
 'QA2-'||upper(p->>'key')||'-'||v,CASE WHEN v=1 THEN 'Standard' ELSE 'Alternate finish' END,
 (p->>'priceMinor')::integer + CASE WHEN v=1 THEN 0 ELSE 1500 END,'GHS',
 CASE WHEN v=1 THEN (p->>'stock')::integer ELSE greatest(0,(p->>'stock')::integer/2) END,
 jsonb_build_object('Finish',CASE WHEN v=1 THEN 'Standard' ELSE 'Alternate' END)::text,now()
FROM qa_catalogue_v2_manifest m CROSS JOIN LATERAL jsonb_array_elements(m.data->'products') p CROSS JOIN generate_series(1,2) v;
INSERT INTO "MarketplaceStockMovement"(id,"variantId","actorId","requestKey",reason,"qtyDelta","balanceAfter")
SELECT v.id||'-opening',v.id,s."ownerId",v.id||'-qa-opening','Synthetic opening QA inventory',v."stockOnHand",v."stockOnHand"
FROM "MarketplaceVariant" v JOIN "MarketplaceStore" s ON s.id=v."storeId"
WHERE v.id LIKE 'qa-ievx-v1-catalog-v2-variant-%' AND v."stockOnHand">0;
DO $verify$
BEGIN
 IF (SELECT count(*) FROM "MarketplaceStore" WHERE id LIKE 'qa-ievx-v1-catalog-v2-store-%') <> 6
 OR (SELECT count(*) FROM "MarketplaceProduct" WHERE id LIKE 'qa-ievx-v1-catalog-v2-product-%') <> 12
 OR (SELECT count(*) FROM "MarketplaceVariant" WHERE id LIKE 'qa-ievx-v1-catalog-v2-variant-%') <> 24
 OR (SELECT sum(jsonb_array_length(images::jsonb)) FROM "MarketplaceProduct" WHERE id LIKE 'qa-ievx-v1-catalog-v2-product-%') <> 84
 OR (SELECT count(*) FROM "MarketplaceStockMovement" WHERE id LIKE 'qa-ievx-v1-catalog-v2-variant-%') <> 22
 THEN RAISE EXCEPTION 'QA_CATALOGUE_V2_COUNTS_MISMATCH'; END IF;
 IF EXISTS (SELECT 1 FROM "MarketplaceVariant" v WHERE id LIKE 'qa-ievx-v1-catalog-v2-variant-%' AND
  ("stockReserved"<>0 OR "stockSold"<>0 OR "stockOnHand"<>coalesce((SELECT sum("qtyDelta") FROM "MarketplaceStockMovement" m WHERE m."variantId"=v.id),0)))
 THEN RAISE EXCEPTION 'QA_CATALOGUE_V2_STOCK_MISMATCH'; END IF;
 IF EXISTS(SELECT 1 FROM "MarketplacePurchaseRequest" WHERE "storeId" LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "MarketplaceSettlementOnboarding" WHERE "storeId" LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "MessageDelivery" WHERE "userId" LIKE 'qa-ievx-v1-catalog-v2-%')
 OR EXISTS(SELECT 1 FROM "OutboxJob" WHERE payload LIKE '%qa-ievx-v1-catalog-v2-%')
 THEN RAISE EXCEPTION 'QA_CATALOGUE_V2_UNEXPECTED_SIDE_EFFECT'; END IF;
END $verify$;
COMMIT;
SELECT 'QA_CATALOGUE_V2_COMMITTED' AS result;
