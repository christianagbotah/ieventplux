#!/usr/bin/env bash
# Disposable CI schema only.
set -euo pipefail
[[ "${CI:-}" = true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" = yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL); if(u.protocol!=="postgresql:"||!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_recording_${RANDOM}_${RANDOM}"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
export PGOPTIONS="-c search_path=$schema"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
CREATE TABLE "StreamProviderClaim" ("broadcastId" TEXT PRIMARY KEY,"reservedMinutes" INTEGER NOT NULL);
INSERT INTO "StreamProviderClaim" VALUES ('legacy',10);
SQL
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_recording_evidence.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "StreamProviderClaim" WHERE "broadcastId"='legacy' AND "reservedMinutes"=10 AND "recordingId" IS NULL AND "recordingDurationSeconds" IS NULL AND "recordingVerifiedAt" IS NULL) THEN RAISE EXCEPTION 'Legacy evidence altered'; END IF;
END $$;
INSERT INTO "StreamProviderClaim" ("broadcastId","reservedMinutes","recordingId","recordingDurationSeconds","recordingVerifiedAt") VALUES ('verified',10,'recording',90,CURRENT_TIMESTAMP);
DO $$ BEGIN
 BEGIN
  INSERT INTO "StreamProviderClaim" ("broadcastId","reservedMinutes","recordingId") VALUES ('duplicate',10,'recording');
  RAISE EXCEPTION 'Duplicate recording accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
END $$;
SQL
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_recording_evidence.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "StreamProviderClaim" WHERE "broadcastId"='verified' AND "recordingId"='recording' AND "recordingDurationSeconds"=90 AND "recordingVerifiedAt" IS NOT NULL) THEN RAISE EXCEPTION 'Existing evidence lost'; END IF;
END $$;
SQL
echo STREAM_RECORDING_MIGRATION_PASS
