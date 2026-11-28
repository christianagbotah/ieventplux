#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" = true && "${IEVENTPLUX_ISOLATED_DB_TEST:-}" = yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL); if(!["localhost","127.0.0.1"].includes(u.hostname)||u.pathname!=="/ieventplux")process.exit(2)'
schema="ievx_personal_meeting_${RANDOM}_${RANDOM}"
trap 'psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "DROP SCHEMA IF EXISTS \"$schema\" CASCADE;" >/dev/null' EXIT
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c "CREATE SCHEMA \"$schema\";"
export PGOPTIONS="-c search_path=$schema"
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -c 'CREATE TABLE "User" ("id" TEXT PRIMARY KEY);'
for i in 1 2; do psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f ops/migrations/20261128_personal_meetings.sql -f ops/migrations/20261128_personal_meeting_contact_invites.sql -f ops/migrations/20261128_personal_meeting_scheduling.sql; done
psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
INSERT INTO "User" ("id") VALUES ('host'),('guest');
INSERT INTO "PersonalMeeting" ("id","hostId","title","updatedAt") VALUES ('room','host','Private meeting',now());
INSERT INTO "PersonalMeetingMember" ("meetingId","userId") VALUES ('room','guest');
INSERT INTO "PersonalMeetingInvite" ("tokenHash","meetingId","expiresAt") VALUES (repeat('a',64),'room',now()+interval '1 hour');
INSERT INTO "PersonalMeetingContactInvite" ("id","meetingId","recipientId","expiresAt","updatedAt") VALUES ('invite','room','guest',now()+interval '1 hour',now());
DO $$ BEGIN
  BEGIN UPDATE "PersonalMeeting" SET "visibility"='INVALID' WHERE "id"='room'; RAISE EXCEPTION 'missing visibility constraint'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO "PersonalMeetingMember" ("meetingId","userId") VALUES ('room','missing'); RAISE EXCEPTION 'missing member FK'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN INSERT INTO "PersonalMeetingInvite" ("tokenHash","meetingId","expiresAt") VALUES ('bad','room',now()); RAISE EXCEPTION 'missing digest check'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SQL
echo PERSONAL_MEETING_MIGRATION_PASSED
