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
