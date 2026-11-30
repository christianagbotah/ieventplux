#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" = true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" = yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL); if(!["localhost","127.0.0.1"].includes(u.hostname)||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_subscription_binding_${RANDOM}_${RANDOM}"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
export PGOPTIONS="-c search_path=$schema"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
CREATE TABLE "Invoice" ("id" TEXT PRIMARY KEY,"amountMinor" INTEGER NOT NULL);
INSERT INTO "Invoice" VALUES ('historical-invoice',1000);
SQL
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261130_subscription_purchase_binding.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM "Invoice" WHERE "id"='historical-invoice' AND "amountMinor"=1000 AND "purchasePlanId" IS NULL AND "purchasePeriodDays" IS NULL) THEN RAISE EXCEPTION 'historical invoice lost or guessed'; END IF;
END $$;
INSERT INTO "Invoice" ("id","amountMinor","purchasePlanId","purchasePeriodDays") VALUES ('new-bound',1000,'plan-ci',30);
SQL
echo SUBSCRIPTION_BINDING_MIGRATION_PASSED
