BEGIN;
ALTER TABLE "PersonalMeeting" ADD COLUMN IF NOT EXISTS "scheduledAt" TIMESTAMP(3), ADD COLUMN IF NOT EXISTS "durationMinutes" INTEGER NOT NULL DEFAULT 60 CHECK ("durationMinutes" BETWEEN 15 AND 480), ADD COLUMN IF NOT EXISTS "seriesId" TEXT, ADD COLUMN IF NOT EXISTS "waitingRoom" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PersonalMeetingMember" ADD COLUMN IF NOT EXISTS "waitingStatus" TEXT NOT NULL DEFAULT 'NONE' CHECK ("waitingStatus" IN ('NONE','PENDING','APPROVED','DENIED'));
CREATE INDEX IF NOT EXISTS "PersonalMeeting_seriesId_scheduledAt_idx" ON "PersonalMeeting"("seriesId","scheduledAt");
COMMIT;
