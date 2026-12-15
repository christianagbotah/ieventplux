#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" == true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" == yes ]] || exit 2
: "${DATABASE_URL:?Disposable database required}"
node -e 'const u=new URL(process.env.DATABASE_URL);if(!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_hold_test_${RANDOM}_${RANDOM}"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
trap 'psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "DROP SCHEMA \"$schema\" CASCADE;"' EXIT
export PGOPTIONS="-c search_path=$schema"
sql(){ psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" "$@"; }
sql <<'SQL'
CREATE TABLE "MarketplacePurchaseRequest" (id TEXT PRIMARY KEY);
CREATE TABLE "MarketplaceVariant" (id TEXT PRIMARY KEY);
INSERT INTO "MarketplacePurchaseRequest" VALUES ('request');
INSERT INTO "MarketplaceVariant" VALUES ('variant');
SQL
for attempt in 1 2; do sql -f ops/migrations/20261127_marketplace_stock_holds.sql; sql -f ops/migrations/20261128_marketplace_checkout_drafts.sql; done
sql <<'SQL'
INSERT INTO "MarketplaceStockHold" (id,"requestId","expiresAt") VALUES ('hold','request',CURRENT_TIMESTAMP);
INSERT INTO "MarketplaceStockHoldLine" VALUES ('hold','variant',2);
INSERT INTO "MarketplaceCheckoutDraft" (id,"holdId",currency,"totalMinor","unitCount",items) VALUES ('review','hold','GHS',100,2,'[{"variantId":"variant","quantity":2}]');
DO $$ BEGIN
 BEGIN UPDATE "MarketplaceCheckoutDraft" SET status='PAID'; RAISE EXCEPTION 'false payment state accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "MarketplaceCheckoutDraft" SET "totalMinor"=0; RAISE EXCEPTION 'invalid amount accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "MarketplaceCheckoutDraft" SET status='EXPIRED'; RAISE EXCEPTION 'missing close timestamp accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
DO $$ BEGIN
 BEGIN
  UPDATE "MarketplaceStockHoldLine" SET quantity=0;
  RAISE EXCEPTION 'invalid quantity accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "MarketplaceStockHold" SET status='RELEASED';
  RAISE EXCEPTION 'missing release time accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  DELETE FROM "MarketplaceVariant";
  RAISE EXCEPTION 'held variant deleted';
 EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN NULL; END;
END $$;
SQL
echo MARKETPLACE_HOLD_MIGRATION_PASS

sql <<'SQL'
CREATE TABLE "MarketplaceProduct" (id TEXT PRIMARY KEY);
INSERT INTO "MarketplaceProduct" VALUES ('model-product');
SQL
for attempt in 1 2; do sql -f ops/migrations/20261214_marketplace_static_models.sql; done
sql <<'SQL'
INSERT INTO "MarketplaceStaticModel" ("productId","revision","bytes","byteSize","sha256","updatedAt")
VALUES ('model-product','fixture-revision',decode('00','hex'),1,repeat('a',64),CURRENT_TIMESTAMP);
DO $$ BEGIN
 BEGIN UPDATE "MarketplaceStaticModel" SET status='UNKNOWN'; RAISE EXCEPTION 'invalid model status accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "MarketplaceStaticModel" SET "byteSize"=2; RAISE EXCEPTION 'invalid model size accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE "MarketplaceStaticModel" SET "sha256"='bad'; RAISE EXCEPTION 'invalid digest accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo MARKETPLACE_STATIC_MODEL_MIGRATION_PASS

for attempt in 1 2; do sql -f ops/migrations/20261215_marketplace_model_origin.sql; done
sql <<'SQL'
DO $$ BEGIN
 IF (SELECT origin FROM "MarketplaceStaticModel" WHERE "productId"='model-product') <> 'UNDECLARED' THEN RAISE EXCEPTION 'legacy model origin must remain undeclared'; END IF;
 BEGIN UPDATE "MarketplaceStaticModel" SET origin='VERIFIED_BY_PLATFORM'; RAISE EXCEPTION 'invalid model origin accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE "MarketplaceStaticModel" SET origin='AI_ASSISTED';
END $$;
SQL
echo MARKETPLACE_MODEL_ORIGIN_MIGRATION_PASS
