#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" == true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" == yes ]] || { echo 'CI-only migration rehearsal' >&2; exit 2; }
: "${DATABASE_URL:?Missing disposable database URL}"
node -e 'const u=new URL(process.env.DATABASE_URL);if(!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux"||!["postgres:","postgresql:"].includes(u.protocol))process.exit(2)'
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
BEGIN;
CREATE ROLE ievx_private_gps_test NOLOGIN;
CREATE SCHEMA ievx_private_gps_test;
SET LOCAL search_path=ievx_private_gps_test;
CREATE TABLE "ServiceEnquiry" (id TEXT PRIMARY KEY);
INSERT INTO "ServiceEnquiry" VALUES ('test');
GRANT USAGE ON SCHEMA ievx_private_gps_test TO ievx_private_gps_test;
\set app_role ievx_private_gps_test
\i ops/migrations/20261220_enquiry_private_location.sql
\i ops/migrations/20261220_enquiry_private_location.sql
DO $$ BEGIN
 IF has_table_privilege('ievx_private_gps_test','ievx_private_gps_test."EnquiryPrivateLocation"','TRUNCATE')
 OR has_table_privilege('ievx_private_gps_test','ievx_private_gps_test."ServiceEnquiry"','SELECT')
 THEN RAISE EXCEPTION 'Overbroad privileges'; END IF;
END $$;
SET LOCAL ROLE ievx_private_gps_test;
SET LOCAL TIME ZONE 'America/Toronto';
INSERT INTO "EnquiryPrivateLocation" VALUES ('test','session','ciphertext',CAST('2026-12-20T10:00:00.000Z' AS timestamp(3)),CAST('2026-12-20T10:00:00.000Z' AS timestamp(3)),CAST('2026-12-20T10:01:00.000Z' AS timestamp(3)));
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM "EnquiryPrivateLocation" WHERE "expiresAt"=timestamp '2026-12-20 10:01:00' AND "expiresAt">CAST('2026-12-20T10:00:30.000Z' AS timestamp(3))) THEN RAISE EXCEPTION 'UTC lease shifted in non-UTC database'; END IF; END $$;
DO $$ BEGIN
 BEGIN UPDATE "EnquiryPrivateLocation" SET "expiresAt"='2026-12-20 10:01:01'; RAISE EXCEPTION 'Overlong TTL accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "EnquiryPrivateLocation" SET "lastSeenAt"='2026-12-20 10:14:59',"expiresAt"='2026-12-20 10:15:01'; RAISE EXCEPTION 'Overlong session accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 IF (SELECT count(*) FROM "EnquiryPrivateLocation")<>1 THEN RAISE EXCEPTION 'Read unavailable'; END IF;
END $$;
UPDATE "EnquiryPrivateLocation" SET "lastSeenAt"='2026-12-20 10:00:15',"expiresAt"='2026-12-20 10:01:15';
DELETE FROM "EnquiryPrivateLocation" WHERE "enquiryId"='test';
RESET ROLE;
ROLLBACK;
SQL
echo 'PASS: private-location migration twice, restricted grants, TTL and deletion'
