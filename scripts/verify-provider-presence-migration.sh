#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" == true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" == yes ]] || { echo 'CI-only migration rehearsal' >&2; exit 2; }
: "${DATABASE_URL:?Missing disposable database URL}"
node -e '
const u=new URL(process.env.DATABASE_URL);
if(!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux"||!["postgres:","postgresql:"].includes(u.protocol))process.exit(2)
'
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
BEGIN;
CREATE SCHEMA ievx_presence_migration_test;
SET LOCAL search_path=ievx_presence_migration_test;
CREATE TABLE "ServiceProviderProfile" ("id" TEXT PRIMARY KEY);
CREATE TABLE "ServiceArea" ("id" TEXT PRIMARY KEY);
INSERT INTO "ServiceProviderProfile" VALUES ('provider');
INSERT INTO "ServiceArea" VALUES ('area');
\i ops/migrations/20261220_provider_service_presence.sql
\i ops/migrations/20261220_provider_service_presence.sql
INSERT INTO "ProviderServicePresence" VALUES ('provider','session','area','2026-12-20 10:00:00','2026-12-20 10:00:00','2026-12-20 10:01:30');
DO $$
BEGIN
 BEGIN
  UPDATE "ProviderServicePresence" SET "expiresAt"='2026-12-20 10:02:00';
  RAISE EXCEPTION 'overlong lease accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE "ProviderServicePresence" SET "lastSeenAt"='2026-12-20 10:14:50',"expiresAt"='2026-12-20 10:16:00';
  RAISE EXCEPTION 'overlong session accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE "ProviderServicePresence" SET "areaId"='unknown';
  RAISE EXCEPTION 'unknown community accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 UPDATE "ProviderServicePresence" SET "lastSeenAt"='2026-12-20 10:00:30',"expiresAt"='2026-12-20 10:02:00';
END $$;
ROLLBACK;
SQL
echo 'PASS: presence migration twice, TTL, hard cap, foreign key and renewal.'
