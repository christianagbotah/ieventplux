BEGIN;
CREATE TABLE IF NOT EXISTS "PersonalMeeting" (
 "id" TEXT PRIMARY KEY, "hostId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "title" TEXT NOT NULL CHECK(length("title") BETWEEN 3 AND 100), "visibility" TEXT NOT NULL DEFAULT 'PRIVATE' CHECK("visibility" IN ('PUBLIC','PRIVATE')),
 "kind" TEXT NOT NULL DEFAULT 'VIDEO' CHECK("kind" IN ('VOICE','VIDEO')), "status" TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK("status" IN ('SCHEDULED','LIVE','ENDED')),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS "PersonalMeeting_visibility_status_createdAt_idx" ON "PersonalMeeting"("visibility","status","createdAt");
CREATE INDEX IF NOT EXISTS "PersonalMeeting_hostId_status_idx" ON "PersonalMeeting"("hostId","status");
CREATE TABLE IF NOT EXISTS "PersonalMeetingMember" (
 "meetingId" TEXT NOT NULL REFERENCES "PersonalMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "status" TEXT NOT NULL DEFAULT 'ADMITTED' CHECK("status" IN ('ADMITTED','BANNED')), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY("meetingId","userId")
);
CREATE INDEX IF NOT EXISTS "PersonalMeetingMember_userId_status_idx" ON "PersonalMeetingMember"("userId","status");
CREATE TABLE IF NOT EXISTS "PersonalMeetingInvite" (
 "tokenHash" TEXT PRIMARY KEY CHECK(length("tokenHash")=64), "meetingId" TEXT NOT NULL REFERENCES "PersonalMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "expiresAt" TIMESTAMP(3) NOT NULL, "redeemedById" TEXT, "revokedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "PersonalMeetingInvite_meetingId_expiresAt_idx" ON "PersonalMeetingInvite"("meetingId","expiresAt");
COMMIT;
