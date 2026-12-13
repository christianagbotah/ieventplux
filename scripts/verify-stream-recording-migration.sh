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

# Rehearse the separate replay counter against legacy and bound recordings.
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_replay_reservation.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "StreamProviderClaim" WHERE "replayReservedViewerMinutes"<>0) THEN RAISE EXCEPTION 'Unexpected initial replay reservation'; END IF;
END $$;
UPDATE "StreamProviderClaim" SET "replayReservedViewerMinutes"=4 WHERE "broadcastId"='verified';
SQL
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_replay_reservation.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "StreamProviderClaim" WHERE "broadcastId"='verified' AND "replayReservedViewerMinutes"=4 AND "recordingId"='recording' AND "reservedMinutes"=10) THEN RAISE EXCEPTION 'Replay migration lost reservation or recording evidence'; END IF;
END $$;
SQL
echo STREAM_REPLAY_MIGRATION_PASS

# Legacy rows remain unstarted. Reapplication preserves the shutdown deadline.
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_start_deadline.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "StreamProviderClaim" WHERE "startRequestedAt" IS NOT NULL OR "startDeadlineAt" IS NOT NULL) THEN RAISE EXCEPTION 'Legacy start state changed'; END IF;
END $$;
UPDATE "StreamProviderClaim" SET "startRequestedAt"='2026-12-13 12:00:00',"startDeadlineAt"='2026-12-13 12:03:00' WHERE "broadcastId"='verified';
SQL
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_start_deadline.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "StreamProviderClaim" WHERE "broadcastId"='verified' AND "startDeadlineAt"='2026-12-13 12:03:00' AND "replayReservedViewerMinutes"=4) THEN RAISE EXCEPTION 'Existing deadline or replay reservation lost'; END IF;
END $$;
SQL
echo STREAM_START_DEADLINE_MIGRATION_PASS

# Additive worker receipt table must survive repeat migration.
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_stop_worker_receipt.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "INSERT INTO \"StreamStopWorkerReceipt\" VALUES ('fixture-account','2026-12-13 12:00:00',true)"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261213_stream_stop_worker_receipt.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "StreamStopWorkerReceipt" WHERE "accountId"='fixture-account' AND "observedAt"='2026-12-13 12:00:00' AND "healthy") THEN RAISE EXCEPTION 'Worker receipt lost'; END IF;
END $$;
SQL
echo STREAM_STOP_WORKER_RECEIPT_MIGRATION_PASS
