#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" = true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" = yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL); if(!["localhost","127.0.0.1"].includes(u.hostname)||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_job_test_${RANDOM}_${RANDOM}"
# Isolated synthetic schema only; no production access.
trap 'psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "DROP SCHEMA IF EXISTS \"$schema\" CASCADE;" >/dev/null' EXIT
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
export PGOPTIONS="-c search_path=$schema"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
CREATE TABLE "Organization" ("id" TEXT PRIMARY KEY);
INSERT INTO "Organization" VALUES ('synthetic');
SQL
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261130_public_job_listings.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
INSERT INTO "PublicJobListing" ("id","orgId","title","description","city","employmentType","applicationInstructions","closesAt","updatedAt")
VALUES ('job','synthetic','Sample','Synthetic','Accra','FULL_TIME','Synthetic',now()+interval '1 day',now());
DO $$ BEGIN
 BEGIN UPDATE "PublicJobListing" SET "status"='PUBLISHED' WHERE "id"='job'; RAISE EXCEPTION 'missing publication constraint'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "PublicJobListing" SET "employmentType"='INVALID' WHERE "id"='job'; RAISE EXCEPTION 'missing employment constraint'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "PublicJobListing" SET "orgId"='missing' WHERE "id"='job'; RAISE EXCEPTION 'missing organization FK'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN UPDATE "PublicJobListing" SET "status"='INVALID' WHERE "id"='job'; RAISE EXCEPTION 'missing status constraint'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
UPDATE "PublicJobListing" SET "status"='PUBLISHED',"publishedAt"=now() WHERE "id"='job';
SQL
echo JOB_PUBLICATION_MIGRATION_PASSED
