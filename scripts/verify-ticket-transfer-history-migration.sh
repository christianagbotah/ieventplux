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
CREATE ROLE ievx_transfer_history_test NOLOGIN;
CREATE SCHEMA ievx_transfer_history_test;
SET LOCAL search_path=ievx_transfer_history_test;
CREATE TABLE "User" ("id" TEXT PRIMARY KEY);
INSERT INTO "User" VALUES ('sender');
GRANT USAGE ON SCHEMA ievx_transfer_history_test TO ievx_transfer_history_test;
\set app_role ievx_transfer_history_test
\i ops/migrations/20261220_ticket_transfer_history.sql
\i ops/migrations/20261220_ticket_transfer_history.sql
DO $$
BEGIN
 IF has_table_privilege('ievx_transfer_history_test','ievx_transfer_history_test."TicketTransferHistory"','UPDATE')
 OR has_table_privilege('ievx_transfer_history_test','ievx_transfer_history_test."TicketTransferHistory"','DELETE')
 OR has_table_privilege('ievx_transfer_history_test','ievx_transfer_history_test."TicketTransferHistory"','TRUNCATE')
 OR has_table_privilege('ievx_transfer_history_test','ievx_transfer_history_test."User"','SELECT')
 THEN RAISE EXCEPTION 'overbroad history grants'; END IF;
END $$;
SET LOCAL ROLE ievx_transfer_history_test;
INSERT INTO "TicketTransferHistory" ("id","formerHolderId","sourceTicketId","eventId","eventTitle","eventStartsAt","eventEndsAt","eventTimezone","organizationName","ticketTypeName","ticketTypeKind") VALUES ('history-test','sender','ticket','event','Test','2026-12-21','2026-12-22','UTC','Test org','General','FREE');
DO $$ BEGIN
 IF (SELECT count(*) FROM "TicketTransferHistory")<>1 THEN RAISE EXCEPTION 'history inaccessible'; END IF;
END $$;
RESET ROLE;
DELETE FROM "User" WHERE id='sender';
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM "TicketTransferHistory") THEN RAISE EXCEPTION 'account deletion failed to cascade'; END IF;
END $$;
ROLLBACK;
SQL
echo 'PASS: transfer history migration twice, append/read grants, account deletion cascade.'
