#!/usr/bin/env bash
# Rehearse the exact additive deployment SQL only against the disposable CI database.
set -euo pipefail
[[ "${CI:-}" == true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" == yes ]] || { echo 'CI-only migration rehearsal' >&2; exit 2; }
: "${DATABASE_URL:?Missing disposable database URL}"
node -e '
const u=new URL(process.env.DATABASE_URL);
if(!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux"||!["postgres:","postgresql:"].includes(u.protocol))process.exit(2)
'
# All schema and data changes roll back, including on SQL error.
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
BEGIN;
CREATE SCHEMA ievx_location_request_migration_test;
SET LOCAL search_path=ievx_location_request_migration_test;
\i ops/migrations/20261220_service_area_requests.sql
\i ops/migrations/20261220_service_area_requests.sql
INSERT INTO "ServiceAreaRequest" ("id","name","region","normalizedName","createdBy") VALUES ('valid','Public community','Greater Accra','public community','synthetic');
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM "ServiceAreaRequest" WHERE "id"='valid' AND "status"='PENDING') THEN RAISE EXCEPTION 'default status invalid'; END IF;
 BEGIN
  INSERT INTO "ServiceAreaRequest" ("id","name","region","normalizedName","createdBy") VALUES ('duplicate','Public community','Greater Accra','public community','synthetic');
  RAISE EXCEPTION 'duplicate name accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 BEGIN
  UPDATE "ServiceAreaRequest" SET "latitude"=5.7 WHERE "id"='valid';
  RAISE EXCEPTION 'partial coordinates accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE "ServiceAreaRequest" SET "latitude"=13,"longitude"=0 WHERE "id"='valid';
  RAISE EXCEPTION 'invalid bounds accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE "ServiceAreaRequest" SET "status"='INVALID' WHERE "id"='valid';
  RAISE EXCEPTION 'invalid state accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 UPDATE "ServiceAreaRequest" SET "latitude"=5.7,"longitude"=-0.03 WHERE "id"='valid';
END $$;
ROLLBACK;
SQL
echo 'PASS: service area request migration twice; defaults, uniqueness, coordinate pair, bounds and state checks.'

# Rehearse the exact follow-up grants on a separate synthetic schema and role.
# Neither this role nor the schema survives ROLLBACK.
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
BEGIN;
CREATE ROLE ievx_location_acl_test NOLOGIN;
CREATE SCHEMA ievx_location_acl_test;
SET LOCAL search_path=ievx_location_acl_test;
CREATE TABLE "ServiceProviderProfile" ("id" TEXT PRIMARY KEY);
CREATE TABLE "ServiceArea" ("id" TEXT PRIMARY KEY);
INSERT INTO "ServiceProviderProfile" VALUES ('provider');
INSERT INTO "ServiceArea" VALUES ('area');
\i ops/migrations/20261220_service_area_requests.sql
\i ops/migrations/20261220_provider_service_presence.sql
GRANT USAGE ON SCHEMA ievx_location_acl_test TO ievx_location_acl_test;
\set app_schema ievx_location_acl_test
\set app_role ievx_location_acl_test
\i ops/migrations/20261220_service_location_runtime_grants.sql
\i ops/migrations/20261220_service_location_runtime_grants.sql
DO $$
BEGIN
 IF has_table_privilege('ievx_location_acl_test','ievx_location_acl_test."ServiceAreaRequest"','DELETE')
 OR has_table_privilege('ievx_location_acl_test','ievx_location_acl_test."ServiceArea"','SELECT')
 OR has_table_privilege('ievx_location_acl_test','ievx_location_acl_test."ProviderServicePresence"','TRUNCATE')
 THEN RAISE EXCEPTION 'overbroad grants'; END IF;
END $$;
SET LOCAL ROLE ievx_location_acl_test;
INSERT INTO "ServiceAreaRequest" ("id","name","region","normalizedName","createdBy") VALUES ('acl','Test','Greater Accra','test','synthetic');
SELECT count(*) FROM "ServiceAreaRequest";
UPDATE "ServiceAreaRequest" SET "status"='APPROVED' WHERE "id"='acl';
INSERT INTO "ProviderServicePresence" VALUES ('provider','session','area','2026-12-20 10:00:00','2026-12-20 10:00:00','2026-12-20 10:01:30');
SELECT count(*) FROM "ProviderServicePresence";
UPDATE "ProviderServicePresence" SET "lastSeenAt"='2026-12-20 10:00:30',"expiresAt"='2026-12-20 10:02:00';
DELETE FROM "ProviderServicePresence" WHERE "providerId"='provider';
RESET ROLE;
ROLLBACK;
SQL
echo 'PASS: scoped runtime grants applied twice; application role can read and write location records without broader privileges.'
