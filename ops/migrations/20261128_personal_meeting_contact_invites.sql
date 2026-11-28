BEGIN;
CREATE TABLE IF NOT EXISTS "PersonalMeetingContactInvite" (
 "id" TEXT PRIMARY KEY, "meetingId" TEXT NOT NULL REFERENCES "PersonalMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "recipientId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK("status" IN ('PENDING','ACCEPTED','DECLINED','REVOKED')),
 "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE("meetingId","recipientId")
);
CREATE INDEX IF NOT EXISTS "PersonalMeetingContactInvite_recipientId_status_expiresAt_idx" ON "PersonalMeetingContactInvite"("recipientId","status","expiresAt");
COMMIT;
