#!/usr/bin/env bash
# Disposable CI only; use a distinct schema with no public-schema search path.
set -euo pipefail
[[ "${CI:-}" = true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" = yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL); if(u.protocol!=="postgresql:"||!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_paystack_fee_${RANDOM}_${RANDOM}"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
export PGOPTIONS="-c search_path=$schema"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
CREATE TABLE "PlatformSandboxCollectionEvidence" ("attemptId" TEXT PRIMARY KEY,"amountMinor" INTEGER NOT NULL);
INSERT INTO "PlatformSandboxCollectionEvidence" VALUES ('legacy',100);
SQL
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261130_paystack_fee_evidence.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "PlatformSandboxCollectionEvidence" WHERE "attemptId"='legacy' AND "amountMinor"=100 AND "chargedMinor" IS NULL AND "feeMinor" IS NULL AND "customerFeeMinor" IS NULL) THEN RAISE EXCEPTION 'Legacy receipt lost or guessed'; END IF;
END $$;
INSERT INTO "PlatformSandboxCollectionEvidence" ("attemptId","amountMinor","chargedMinor","feeMinor","customerFeeMinor") VALUES ('fee-inclusive',100,102,2,2);
SQL
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261130_paystack_fee_evidence.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "PlatformSandboxCollectionEvidence" WHERE "attemptId"='fee-inclusive' AND "amountMinor"=100 AND "chargedMinor"=102 AND "feeMinor"=2 AND "customerFeeMinor"=2) THEN RAISE EXCEPTION 'Repeated migration altered evidence'; END IF;
END $$;
SQL
echo PAYSTACK_FEE_EVIDENCE_MIGRATION_PASSED
