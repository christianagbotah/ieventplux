#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" = true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" = yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL); if(!["localhost","127.0.0.1"].includes(u.hostname)||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_feature_test_${RANDOM}_${RANDOM}"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
export PGOPTIONS="-c search_path=$schema"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
CREATE TABLE "ServiceProviderProfile" ("id" TEXT PRIMARY KEY);
INSERT INTO "ServiceProviderProfile" VALUES ('existing-provider');
SQL
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261130_featured_service_providers.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "ServiceProviderProfile" WHERE "id"='existing-provider' AND "featuredUntil" IS NULL) THEN RAISE EXCEPTION 'legacy row lost or unexpectedly featured'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname=current_schema() AND indexname='ServiceProviderProfile_featuredUntil_idx') THEN RAISE EXCEPTION 'missing feature index'; END IF;
END $$;
UPDATE "ServiceProviderProfile" SET "featuredUntil"=now()+interval '7 days';
SQL
echo FEATURED_SERVICE_MIGRATION_PASSED
