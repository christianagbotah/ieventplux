#!/usr/bin/env bash
# Disposable GitHub Actions service database only. Never load staging credentials here.
set -euo pipefail
[[ "${CI:-}" == true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" == yes ]] || exit 2
: "${DATABASE_URL:?CI database required}"
node -e 'const u=new URL(process.env.DATABASE_URL);if(!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="5432"||u.pathname!=="/ieventplux")process.exit(2)'
# Isolate all records in a new CI-only schema. No existing rows or provider calls.
# The source is a schema-only export from the fresh CI service, not staging.
# A separate database avoids cross-schema foreign keys and default search paths.
fixture_db="ievx_fixture_ci_${RANDOM}_${RANDOM}"
fixture_url=$(node -e 'const u=new URL(process.env.DATABASE_URL);u.pathname="/"+process.argv[1];console.log(u.toString())' "$fixture_db")
psql -Xq -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE ROLE ieventplux_app NOLOGIN;"
psql -Xq -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE DATABASE \"$fixture_db\" OWNER ieventplux_app;"
# The ephemeral Actions postgres service is discarded by GitHub after the job.
pg_dump --schema-only --no-owner --no-acl -d "$DATABASE_URL" | { printf 'SET ROLE ieventplux_app;\n'; cat; } | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
seed(){ { printf 'SET ROLE ieventplux_app;\n'; cat ops/qa/staging-fixtures.sql; } | psql -Xq -v ON_ERROR_STOP=1 -v password_hash=CI_FIXTURE_NO_LOGIN -d "$fixture_url"; }
seed
{ printf 'SET ROLE ieventplux_app;\n'; cat ops/qa/verify-fixture-batch.sql; } | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
if seed; then echo 'ERROR: duplicate QA fixture load accepted'; exit 1; fi
{ printf 'SET ROLE ieventplux_app;\n'; cat ops/qa/verify-fixture-batch.sql; } | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
echo QA_FIXTURE_REHEARSAL_PASS
# Add unrelated synthetic, non-login sentinel records in the disposable DB.
{ printf 'SET ROLE ieventplux_app;\n'; cat <<'SQL'
INSERT INTO "User" (id,email,"passwordHash","displayName","updatedAt") VALUES ('cleanup-ci-sentinel','cleanup-ci-sentinel@example.invalid','CI_FIXTURE_NO_LOGIN','Unrelated CI sentinel',now());
INSERT INTO "Category" (id,name,slug) VALUES ('cleanup-ci-taxonomy','Unrelated CI taxonomy','cleanup-ci-taxonomy');
SQL
} | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
# The cross-boundary row is created inside the same transaction and rolled back
# when the cleanup guard refuses it. No real user or payment data is involved.
set +e
result=$({ printf 'SET ROLE ieventplux_app;\nBEGIN;\nINSERT INTO "EventInterest" (id,"userId","eventId",kind) VALUES (\x27cleanup-ci-cross-link\x27,\x27cleanup-ci-sentinel\x27,\x27qa27-event-music\x27,\x27SAVE\x27);\n'; cat ops/qa/rehearse-fixture-cleanup.sql; } | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url" 2>&1)
rc=$?
set -e
if [[ "$rc" == 0 || "$result" != *QA_CLEANUP_CROSS_BOUNDARY_REFERENCE* ]]; then printf '%s\n' "$result"; echo 'Cross-boundary cleanup refusal failed'; exit 1; fi
echo QA_CLEANUP_CROSS_BOUNDARY_REJECTED
{ printf 'SET ROLE ieventplux_app;\n'; cat ops/qa/rehearse-fixture-cleanup.sql; } | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
# Rehearsal must roll back: baseline fixture and sentinel rows still exist.
{ printf 'SET ROLE ieventplux_app;\n'; cat ops/qa/verify-fixture-batch.sql; } | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
echo QA_CLEANUP_ROLLBACK_VERIFIED

# Independently scoped fictional speaker event, after the existing batch checks.
{ printf 'SET ROLE ieventplux_app;\n'; cat ops/qa/speaker-showcase.sql; } | psql -Xq -v ON_ERROR_STOP=1 -v qa_org_id=qa27-org-events -d "$fixture_url"
psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url" <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM "EventContributor" WHERE "eventId"='qa-speaker-showcase-20261202' AND published AND bio IS NOT NULL AND "professionalTitle" IS NOT NULL AND "photoUrl" IS NOT NULL)<>4 THEN RAISE EXCEPTION 'QA speaker details missing'; END IF;
 IF (SELECT count(*) FROM "EventContributor" WHERE "eventId"='qa-speaker-showcase-20261202' AND "contactConsent" AND "contactEmail" IS NOT NULL)<>1 THEN RAISE EXCEPTION 'QA consent mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "TicketType" WHERE "eventId"='qa-speaker-showcase-20261202') THEN RAISE EXCEPTION 'QA showcase must not sell tickets'; END IF;
END $$;
SQL
echo QA_SPEAKER_SHOWCASE_PASS


# Rehearse expansion from the previous Ghana-only database constraint.
{ printf 'SET ROLE ieventplux_app;\nBEGIN;\n'; cat <<'SQL'
DO $old$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='"ServiceProviderProfile"'::regclass AND conname='ServiceProviderProfile_country_check') THEN ALTER TABLE "ServiceProviderProfile" ADD CONSTRAINT "ServiceProviderProfile_country_check" CHECK ("country"='GH'); END IF; END $old$;
SQL
cat ops/migrations/20261202_service_registration_choices.sql
cat <<'SQL'
DO $check$ DECLARE owner_id text; BEGIN
 SELECT "ownerId" INTO owner_id FROM "ServiceProviderProfile" WHERE id LIKE 'qa27-%' LIMIT 1;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Missing synthetic provider'; END IF;
 INSERT INTO "ServiceProviderProfile"(id,"ownerId",category,country,community,"displayName","serviceDescription","updatedAt") VALUES ('service-choice-ci',owner_id,'OTHER:dispatch rider','NG','Demo area','Demo business','Fictional delivery service',now());
 BEGIN
  UPDATE "ServiceProviderProfile" SET "reviewStatus"='APPROVED',"jurisdictionApproved"=true,"published"=true WHERE id='service-choice-ci';
  RAISE EXCEPTION 'Unclassified or nonpilot listing escaped guard';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE "ServiceProviderProfile" SET country='ZZ' WHERE id='service-choice-ci';
  RAISE EXCEPTION 'Invalid country escaped guard';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $check$;
ROLLBACK;
SQL
} | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
echo SERVICE_REGISTRATION_CHOICES_REHEARSAL_PASS

# Rehearse idempotent recipient fingerprint addition; historical rows may remain null.
{ printf 'SET ROLE ieventplux_app;\nBEGIN;\n'; cat ops/migrations/20261203_sandbox_recipient_fingerprint.sql; cat ops/migrations/20261203_sandbox_recipient_fingerprint.sql; cat <<'SQL'
DO $recipient$ BEGIN
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('MarketplaceSettlementOnboarding','OrganizationSettlementOnboarding') AND column_name='recipientFingerprint' AND is_nullable='YES' AND data_type='text')<>2 THEN RAISE EXCEPTION 'Recipient migration contract mismatch'; END IF;
END $recipient$;
ROLLBACK;
SQL
} | psql -Xq -v ON_ERROR_STOP=1 -d "$fixture_url"
echo SANDBOX_RECIPIENT_FINGERPRINT_MIGRATION_PASS
